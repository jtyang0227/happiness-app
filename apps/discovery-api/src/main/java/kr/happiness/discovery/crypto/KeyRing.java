package kr.happiness.discovery.crypto;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import kr.happiness.discovery.config.DiscoveryProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 키 묶음. 데이터 키(DEK, AES-256)는 디스크에 평문으로 두지 않고 하이브리드 KEM으로 감싼 봉투로만 저장한다.
 * keyDir가 비어 있으면 메모리에서만 만든다(시험). 운영에서는 비밀 파일로 키 폴더를 마운트한다.
 * 개인키 파일은 소유자만 읽기(600). 키 원문은 로그에 남기지 않는다.
 *
 * <p>키는 세 종류이고 각각 id를 바꿔 켜면 교체된다.
 * <ul>
 * <li>데이터 키(active-kid): 새 키를 만들고, 옛 값은 {@link KeyRotationService}가 옮긴다.
 * <li>서명 키(signing-kid): 새 서명만 새 키로 한다. 옛 서명은 남아 있는 공개키(.pub)로 계속 검증한다.
 * <li>KEM 키(kem-kid): 켜질 때 데이터 키 봉투를 전부 새 KEM 키로 다시 감싼다. DB의 값은 그대로다.
 * </ul>
 */
@Component
public class KeyRing {
    private static final Logger log = LoggerFactory.getLogger(KeyRing.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    /** id 없이 저장된 첫 서명 키·KEM 키. 키 id가 붙지 않은 옛 서명과 옛 봉투도 이 키로 본다. */
    static final String FIRST_SIGNING_KID = "s1";
    static final String FIRST_KEM_KID = "m1";
    static final String KID_PATTERN = "[A-Za-z0-9_-]{1,32}";

    /** 봉투 새 형식의 첫 4바이트("DEK2"). 옛 형식은 첫 4바이트가 X25519 캡슐 길이(32)다. */
    private static final int ENVELOPE_V2 = 0x44454B32;

    private final String activeKid;
    private final String signingKid;
    private final String kemKid;
    private final Map<String, SecretKey> dataKeys = new LinkedHashMap<>();
    private final Map<String, HybridKem.Keys> kemKeys = new TreeMap<>();
    private final Map<String, PublicKey> verifyKeys = new TreeMap<>();
    private final KeyPair signing;
    private final List<String> retiredSigningPrivates;

    public KeyRing(DiscoveryProperties props) {
        var crypto = props.crypto();
        this.activeKid = requireKid("active-kid", crypto.activeKid());
        this.signingKid = requireKid("signing-kid", crypto.signingKid());
        this.kemKid = requireKid("kem-kid", crypto.kemKid());
        try {
            if (crypto.keyDir() == null || crypto.keyDir().isBlank()) {
                kemKeys.put(kemKid, HybridKem.generate());
                signing = KeyPairGenerator.getInstance("ML-DSA-65").generateKeyPair();
                verifyKeys.put(signingKid, signing.getPublic());
                retiredSigningPrivates = List.of();
                dataKeys.put(activeKid, newDataKey());
                log.info("crypto: in-memory keys kid={}", activeKid);
                return;
            }
            Path root = Path.of(crypto.keyDir());
            Files.createDirectories(root);
            KeyFiles files = new KeyFiles(root);
            // 서버 두 대가 같은 폴더로 동시에 처음 켜지면 서로 다른 키를 만들어 덮어쓸 수 있다 → 한 대씩 읽고 만든다
            synchronized (KeyRing.class) {
                try (FileChannel lock = lock(root)) {
                    loadKemKeys(files);
                    signing = files.loadOrCreate(KeyFiles.name("mldsa", FIRST_SIGNING_KID, signingKid), "ML-DSA-65", "ML-DSA");
                    for (String kid : files.kids("mldsa", FIRST_SIGNING_KID, ".pub")) {
                        verifyKeys.put(kid, files.loadPublic(KeyFiles.name("mldsa", FIRST_SIGNING_KID, kid), "ML-DSA"));
                    }
                    retiredSigningPrivates = files.kids("mldsa", FIRST_SIGNING_KID, ".key").stream()
                            .filter(k -> !k.equals(signingKid)).toList();
                    loadDataKeys(files);
                }
            }
            log.info("crypto: loaded kids={} active={} signing={} (verify {}) kem={}",
                    dataKeys.keySet(), activeKid, signingKid, verifyKeys.keySet(), kemKid);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("crypto key setup failed", e);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 키 id는 저장 형식(v1.&lt;kid&gt;.&lt;값&gt;)과 파일 이름에 그대로 들어가므로 점·슬래시를 막는다. */
    private static String requireKid(String property, String kid) {
        if (kid == null || !kid.matches(KID_PATTERN)) {
            throw new IllegalStateException("discovery.crypto." + property + "는 영문·숫자·_·-만 32자까지 쓸 수 있어요.");
        }
        return kid;
    }

    /** 읽기 전용으로 마운트한 폴더에는 새로 쓸 일이 없으므로 잠그지 않는다(null). 닫으면 풀린다. */
    private static FileChannel lock(Path root) throws IOException {
        if (!Files.isWritable(root)) return null;
        FileChannel ch = FileChannel.open(root.resolve(".lock"), StandardOpenOption.CREATE, StandardOpenOption.WRITE);
        try {
            ch.lock();
            return ch;
        } catch (IOException | RuntimeException e) {
            ch.close();
            throw e;
        }
    }

    private void loadKemKeys(KeyFiles files) throws GeneralSecurityException, IOException {
        kemKeys.put(kemKid, new HybridKem.Keys(
                files.loadOrCreate(KeyFiles.name("x25519", FIRST_KEM_KID, kemKid), "X25519", "X25519"),
                files.loadOrCreate(KeyFiles.name("mlkem", FIRST_KEM_KID, kemKid), "ML-KEM-768", "ML-KEM")));
        List<String> x25519 = files.kids("x25519", FIRST_KEM_KID, ".key");
        for (String kid : files.kids("mlkem", FIRST_KEM_KID, ".key")) {
            if (kemKeys.containsKey(kid) || !x25519.contains(kid)) continue;
            kemKeys.put(kid, new HybridKem.Keys(files.load(KeyFiles.name("x25519", FIRST_KEM_KID, kid), "X25519"),
                    files.load(KeyFiles.name("mlkem", FIRST_KEM_KID, kid), "ML-KEM")));
        }
    }

    /** 옛 KEM 키로 감싼 봉투는 지금 KEM 키로 다시 감싼다. 하나라도 못 열면 켜지지 않는다(열리지 않는 키로 계속 돌지 않게). */
    private void loadDataKeys(KeyFiles files) throws GeneralSecurityException, IOException {
        if (!Files.exists(files.path(activeKid + ".dek"))) {
            files.write(files.path(activeKid + ".dek"), wrap(activeKid, newDataKey()));
        }
        for (String kid : files.names(".dek")) {
            Path file = files.path(kid + ".dek");
            byte[] envelope = Files.readAllBytes(file);
            SecretKey key = unwrap(kid, envelope);
            String wrappedBy = envelopeKemKid(envelope);
            if (!wrappedBy.equals(kemKid)) {
                byte[] renewed = wrap(kid, key);
                if (!MessageDigest.isEqual(unwrap(kid, renewed).getEncoded(), key.getEncoded())) {
                    throw new GeneralSecurityException("rewrapped key does not match");
                }
                files.write(file, renewed);
                log.info("crypto: rewrapped data key kid={} kem {} -> {}", kid, wrappedBy, kemKid);
            }
            dataKeys.put(kid, key);
        }
    }

    public String activeKid() { return activeKid; }

    /** 풀 수 있는 키 id 전부(지금 쓰는 키 포함). */
    public Set<String> kids() { return Collections.unmodifiableSet(dataKeys.keySet()); }

    public SecretKey dataKey(String kid) {
        SecretKey k = dataKeys.get(kid);
        if (k == null) throw new IllegalArgumentException("unknown key id");
        return k;
    }

    public String signingKid() { return signingKid; }

    public KeyPair signing() { return signing; }

    /** 서명을 검증할 공개키 전부. 교체한 옛 키도 .pub이 있으면 들어 있다. */
    public Map<String, PublicKey> verifyKeys() { return Collections.unmodifiableMap(verifyKeys); }

    /** 더는 서명하지 않는데 개인키 파일이 남아 있는 서명 키 id. */
    public List<String> retiredSigningPrivates() { return retiredSigningPrivates; }

    public String kemKid() { return kemKid; }

    /** 데이터 키를 다시 감싼 뒤라 아무것도 감싸고 있지 않은 옛 KEM 키 id. */
    public List<String> retiredKemKids() { return kemKeys.keySet().stream().filter(k -> !k.equals(kemKid)).toList(); }

    public PublicKey mlKemPublic() { return kemKeys.get(kemKid).mlKem().getPublic(); }

    public PublicKey x25519Public() { return kemKeys.get(kemKid).x25519().getPublic(); }

    private static SecretKey newDataKey() {
        byte[] dek = new byte[32];
        RANDOM.nextBytes(dek);
        return new SecretKeySpec(dek, "AES");
    }

    /** DEK를 지금 KEM 키로 감싼다: [DEK2][KEM 키 id][x25519 캡슐][ML-KEM 캡슐][iv][감싼 DEK]. */
    private byte[] wrap(String kid, SecretKey dek) throws GeneralSecurityException {
        HybridKem.Encapsulated e = HybridKem.encapsulate(x25519Public(), mlKemPublic());
        byte[] iv = new byte[12];
        RANDOM.nextBytes(iv);
        byte[] wrapped = aes(Cipher.ENCRYPT_MODE, e.key(), iv, aad(kemKid, kid), dek.getEncoded());
        var bytes = new ByteArrayOutputStream();
        try (var out = new DataOutputStream(bytes)) {
            out.writeInt(ENVELOPE_V2);
            out.writeUTF(kemKid);
            for (byte[] part : new byte[][] {e.x25519Encapsulation(), e.mlKemEncapsulation(), iv, wrapped}) {
                out.writeInt(part.length);
                out.write(part);
            }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
        return bytes.toByteArray();
    }

    /** 두 키 id를 묶어, 다른 데이터 키의 봉투를 이름만 바꿔 끼우면 열리지 않게 한다. */
    private static byte[] aad(String kemKid, String kid) {
        return ("dek|" + kemKid + "|" + kid).getBytes(StandardCharsets.UTF_8);
    }

    private static String envelopeKemKid(byte[] envelope) throws GeneralSecurityException {
        try (var in = new DataInputStream(new ByteArrayInputStream(envelope))) {
            return in.readInt() == ENVELOPE_V2 ? in.readUTF() : FIRST_KEM_KID;
        } catch (IOException ex) {
            throw new GeneralSecurityException("bad envelope", ex);
        }
    }

    private SecretKey unwrap(String kid, byte[] envelope) throws GeneralSecurityException {
        String by = envelopeKemKid(envelope);
        HybridKem.Keys kem = kemKeys.get(by);
        if (kem == null) throw new GeneralSecurityException("no KEM key for " + kid + ".dek");
        byte[][] parts = new byte[4][];
        byte[] aad;
        try (var in = new DataInputStream(new ByteArrayInputStream(envelope))) {
            in.mark(4);
            if (in.readInt() == ENVELOPE_V2) {
                in.readUTF();
                aad = aad(by, kid);
            } else {
                in.reset();
                aad = "dek".getBytes(StandardCharsets.UTF_8);
            }
            for (int i = 0; i < 4; i++) {
                int n = in.readInt();
                if (n < 0 || n > 4096) throw new GeneralSecurityException("bad envelope");
                parts[i] = in.readNBytes(n);
            }
        } catch (IOException ex) {
            throw new GeneralSecurityException("bad envelope", ex);
        }
        SecretKey kek = HybridKem.decapsulate(kem.x25519().getPrivate(), kem.mlKem().getPrivate(), parts[0], parts[1]);
        return new SecretKeySpec(aes(Cipher.DECRYPT_MODE, kek, parts[2], aad, parts[3]), "AES");
    }

    private static byte[] aes(int mode, SecretKey key, byte[] iv, byte[] aad, byte[] input) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(mode, key, new GCMParameterSpec(128, iv));
        c.updateAAD(aad);
        return c.doFinal(input);
    }
}
