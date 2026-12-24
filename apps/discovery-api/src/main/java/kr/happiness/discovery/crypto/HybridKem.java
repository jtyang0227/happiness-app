package kr.happiness.discovery.crypto;

import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import javax.crypto.KDF;
import javax.crypto.KEM;
import javax.crypto.SecretKey;
import javax.crypto.spec.HKDFParameterSpec;

/**
 * 하이브리드 키 캡슐화: 고전 X25519(DHKEM) + 양자 내성 ML-KEM-768(FIPS 203).
 * 두 공유 비밀을 HKDF-SHA256으로 합쳐 AES-256 키를 만든다 → 둘 중 하나만 깨져도 키는 안전하다
 * (지금 모아 두었다가 나중에 양자 컴퓨터로 푸는 공격에 대비, 아직 검증이 짧은 ML-KEM의 위험도 X25519가 막는다).
 * 전부 JDK 25 표준 API(JEP 452 KEM, 496 ML-KEM, 510 KDF) — 외부 라이브러리 없음.
 */
public final class HybridKem {
    public static final String INFO = "happiness-discovery/hybrid-kem/v1";

    private HybridKem() {}

    public record Keys(KeyPair x25519, KeyPair mlKem) {}

    /** 캡슐화 결과: 상대에게 보낼 두 캡슐 + 내가 쓸 키. */
    public record Encapsulated(byte[] x25519Encapsulation, byte[] mlKemEncapsulation, SecretKey key) {}

    public static Keys generate() throws GeneralSecurityException {
        return new Keys(KeyPairGenerator.getInstance("X25519").generateKeyPair(),
                KeyPairGenerator.getInstance("ML-KEM-768").generateKeyPair());
    }

    public static Encapsulated encapsulate(PublicKey x25519, PublicKey mlKem) throws GeneralSecurityException {
        KEM.Encapsulated a = KEM.getInstance("DHKEM").newEncapsulator(x25519).encapsulate();
        KEM.Encapsulated b = KEM.getInstance("ML-KEM").newEncapsulator(mlKem).encapsulate();
        return new Encapsulated(a.encapsulation(), b.encapsulation(), combine(a.key(), b.key(), a.encapsulation(), b.encapsulation()));
    }

    public static SecretKey decapsulate(PrivateKey x25519, PrivateKey mlKem, byte[] x25519Enc, byte[] mlKemEnc)
            throws GeneralSecurityException {
        SecretKey a = KEM.getInstance("DHKEM").newDecapsulator(x25519).decapsulate(x25519Enc);
        SecretKey b = KEM.getInstance("ML-KEM").newDecapsulator(mlKem).decapsulate(mlKemEnc);
        return combine(a, b, x25519Enc, mlKemEnc);
    }

    /** 공유 비밀 둘을 IKM으로, 두 캡슐을 info에 넣어 묶는다(캡슐을 바꿔 끼우면 다른 키가 나온다). */
    private static SecretKey combine(SecretKey a, SecretKey b, byte[] encA, byte[] encB) throws GeneralSecurityException {
        byte[] info = concat(INFO.getBytes(java.nio.charset.StandardCharsets.UTF_8), encA, encB);
        KDF hkdf = KDF.getInstance("HKDF-SHA256");
        return hkdf.deriveKey("AES", HKDFParameterSpec.ofExtract().addIKM(a).addIKM(b).thenExpand(info, 32));
    }

    static byte[] concat(byte[]... parts) {
        int n = 0;
        for (byte[] p : parts) n += p.length;
        byte[] out = new byte[n];
        int o = 0;
        for (byte[] p : parts) {
            System.arraycopy(p, 0, out, o, p.length);
            o += p.length;
        }
        return out;
    }
}
