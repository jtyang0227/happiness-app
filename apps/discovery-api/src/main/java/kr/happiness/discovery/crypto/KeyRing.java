package kr.happiness.discovery.crypto;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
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
 */
@Component
public class KeyRing {
    private static final Logger log = LoggerFactory.getLogger(KeyRing.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final String activeKid;
    private final Map<String, SecretKey> dataKeys = new LinkedHashMap<>();
    private final HybridKem.Keys kemKeys;
    private final KeyPair signing;

    public KeyRing(DiscoveryProperties props) {
        this.activeKid = props.crypto().activeKid();
        // 암호문 형식 v1.<kid>.<값>과 파일 이름에 그대로 들어가므로 점·슬래시를 막는다
        if (activeKid == null || !activeKid.matches("[A-Za-z0-9_-]{1,32}")) {
            throw new IllegalStateException("discovery.crypto.active-kid는 영문·숫자·_·-만 32자까지 쓸 수 있어요.");
        }
        String dir = props.crypto().keyDir();
        try {
            if (dir == null || dir.isBlank()) {
                kemKeys = HybridKem.generate();
                signing = KeyPairGenerator.getInstance("ML-DSA-65").generateKeyPair();
                dataKeys.put(activeKid, unwrap(wrapNew()));
                log.info("crypto: in-memory keys kid={}", activeKid);
            } else {
                Path root = Path.of(dir);
                Files.createDirectories(root);
                kemKeys = new HybridKem.Keys(loadOrCreate(root, "x25519", "X25519", "X25519"),
                        loadOrCreate(root, "mlkem", "ML-KEM-768", "ML-KEM"));
                signing = loadOrCreate(root, "mldsa", "ML-DSA-65", "ML-DSA");
                Path dek = root.resolve(activeKid + ".dek");
                if (!Files.exists(dek)) writePrivate(dek, wrapNew());
                try (var files = Files.list(root)) {
                    for (Path p : files.filter(f -> f.getFileName().toString().endsWith(".dek")).sorted().toList()) {
                        String kid = p.getFileName().toString().replace(".dek", "");
                        dataKeys.put(kid, unwrap(Files.readAllBytes(p)));
                    }
                }
                log.info("crypto: loaded kids={} active={}", dataKeys.keySet(), activeKid);
            }
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("crypto key setup failed", e);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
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

    public KeyPair signing() { return signing; }

    public PublicKey mlKemPublic() { return kemKeys.mlKem().getPublic(); }

    public PublicKey x25519Public() { return kemKeys.x25519().getPublic(); }

    /** 새 DEK를 만들고 하이브리드 KEM으로 감싼다: [x25519 캡슐][ML-KEM 캡슐][iv][감싼 DEK]. */
    private byte[] wrapNew() throws GeneralSecurityException {
        byte[] dek = new byte[32];
        RANDOM.nextBytes(dek);
        HybridKem.Encapsulated e = HybridKem.encapsulate(kemKeys.x25519().getPublic(), kemKeys.mlKem().getPublic());
        byte[] iv = new byte[12];
        RANDOM.nextBytes(iv);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, e.key(), new GCMParameterSpec(128, iv));
        c.updateAAD("dek".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        byte[] wrapped = c.doFinal(dek);
        var bytes = new ByteArrayOutputStream();
        try (var out = new DataOutputStream(bytes)) {
            for (byte[] part : new byte[][] {e.x25519Encapsulation(), e.mlKemEncapsulation(), iv, wrapped}) {
                out.writeInt(part.length);
                out.write(part);
            }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
        return bytes.toByteArray();
    }

    private SecretKey unwrap(byte[] envelope) throws GeneralSecurityException {
        byte[][] parts = new byte[4][];
        try (var in = new DataInputStream(new java.io.ByteArrayInputStream(envelope))) {
            for (int i = 0; i < 4; i++) {
                int n = in.readInt();
                if (n < 0 || n > 4096) throw new GeneralSecurityException("bad envelope");
                parts[i] = in.readNBytes(n);
            }
        } catch (IOException ex) {
            throw new GeneralSecurityException("bad envelope", ex);
        }
        SecretKey kek = HybridKem.decapsulate(kemKeys.x25519().getPrivate(), kemKeys.mlKem().getPrivate(), parts[0], parts[1]);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, kek, new GCMParameterSpec(128, parts[2]));
        c.updateAAD("dek".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return new SecretKeySpec(c.doFinal(parts[3]), "AES");
    }

    private static KeyPair loadOrCreate(Path root, String name, String genAlg, String factoryAlg)
            throws GeneralSecurityException, IOException {
        Path priv = root.resolve(name + ".key");
        Path pub = root.resolve(name + ".pub");
        if (Files.exists(priv) && Files.exists(pub)) {
            KeyFactory f = KeyFactory.getInstance(factoryAlg);
            PrivateKey sk = f.generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(Files.readString(priv).strip())));
            PublicKey pk = f.generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(Files.readString(pub).strip())));
            return new KeyPair(pk, sk);
        }
        KeyPair kp = KeyPairGenerator.getInstance(genAlg).generateKeyPair();
        writePrivate(priv, Base64.getEncoder().encode(kp.getPrivate().getEncoded()));
        Files.writeString(pub, Base64.getEncoder().encodeToString(kp.getPublic().getEncoded()));
        return kp;
    }

    private static void writePrivate(Path p, byte[] content) throws IOException {
        Files.write(p, content);
        try {
            Files.setPosixFilePermissions(p, PosixFilePermissions.fromString("rw-------"));
        } catch (UnsupportedOperationException ignored) {
            // POSIX가 아닌 파일 시스템
        }
    }
}
