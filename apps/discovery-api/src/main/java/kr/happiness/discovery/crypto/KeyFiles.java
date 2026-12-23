package kr.happiness.discovery.crypto;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.List;

/**
 * 키 폴더의 파일. 비대칭 키는 용도별 이름에 키 id를 붙인다: mldsa-s2.key(개인키)·mldsa-s2.pub(공개키).
 * 처음 쓰던 키는 id 없이 저장돼 있어 mldsa.key = s1, mlkem.key·x25519.key = m1로 읽는다.
 */
final class KeyFiles {
    private final Path root;

    KeyFiles(Path root) { this.root = root; }

    Path path(String fileName) { return root.resolve(fileName); }

    /** 확장자가 ext인 파일 이름(확장자 제외). */
    List<String> names(String ext) throws IOException {
        try (var files = Files.list(root)) {
            return files.map(f -> f.getFileName().toString()).filter(n -> n.endsWith(ext))
                    .map(n -> n.substring(0, n.length() - ext.length())).sorted().toList();
        }
    }

    /** base(예: mldsa) 용도의 키 id. ext로 개인키(.key)·공개키(.pub) 중 어느 쪽이 있는지 고른다. */
    List<String> kids(String base, String firstKid, String ext) throws IOException {
        return names(ext).stream().filter(n -> n.equals(base) || n.startsWith(base + "-"))
                .map(n -> n.equals(base) ? firstKid : n.substring(base.length() + 1)).toList();
    }

    static String name(String base, String firstKid, String kid) {
        return kid.equals(firstKid) ? base : base + "-" + kid;
    }

    /**
     * 둘 다 있으면 읽고 둘 다 없으면 만든다. 하나만 있으면 멈춘다 —
     * 새로 만들어 덮어쓰면 옛 공개키를 잃어 예전 서명을 다시는 검증하지 못한다.
     */
    KeyPair loadOrCreate(String name, String genAlg, String factoryAlg) throws GeneralSecurityException, IOException {
        Path priv = path(name + ".key");
        Path pub = path(name + ".pub");
        if (Files.exists(priv) != Files.exists(pub)) {
            throw new IllegalStateException("키 폴더에 " + name + ".key와 " + name + ".pub 중 하나만 있어요. "
                    + "교체가 끝난 키라면 새 키 id를 쓰고, 아니면 빠진 파일을 백업에서 되살려 주세요.");
        }
        if (Files.exists(priv)) return load(name, factoryAlg);
        KeyPair kp = KeyPairGenerator.getInstance(genAlg).generateKeyPair();
        write(priv, Base64.getEncoder().encode(kp.getPrivate().getEncoded()));
        write(pub, Base64.getEncoder().encode(kp.getPublic().getEncoded()));
        return kp;
    }

    KeyPair load(String name, String factoryAlg) throws GeneralSecurityException, IOException {
        return new KeyPair(loadPublic(name, factoryAlg),
                KeyFactory.getInstance(factoryAlg).generatePrivate(new PKCS8EncodedKeySpec(decode(path(name + ".key")))));
    }

    PublicKey loadPublic(String name, String factoryAlg) throws GeneralSecurityException, IOException {
        return KeyFactory.getInstance(factoryAlg).generatePublic(new X509EncodedKeySpec(decode(path(name + ".pub"))));
    }

    private static byte[] decode(Path p) throws IOException {
        return Base64.getDecoder().decode(Files.readString(p).strip());
    }

    /** 임시 파일(소유자만 읽기)에 다 쓴 뒤 한 번에 바꾼다 — 쓰다가 꺼져도 옛 파일이 그대로 남는다. */
    void write(Path target, byte[] content) throws IOException {
        Path tmp = Files.createTempFile(root, "new-", ".tmp");
        try {
            try (FileChannel ch = FileChannel.open(tmp, StandardOpenOption.WRITE)) {
                ByteBuffer buf = ByteBuffer.wrap(content);
                while (buf.hasRemaining()) ch.write(buf);
                ch.force(true);
            }
            Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }
}
