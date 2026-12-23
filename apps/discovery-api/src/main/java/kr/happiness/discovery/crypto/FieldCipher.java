package kr.happiness.discovery.crypto;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import org.springframework.stereotype.Component;

/**
 * 필드 암호화: AES-256-GCM, 형식 {@code v1.<kid>.<base64url(iv||암호문)>}.
 * AAD에 "어느 칸의 값인지"를 넣어 다른 칸으로 옮겨 붙이면 복호화가 실패한다.
 */
@Component
public class FieldCipher {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DEC = Base64.getUrlDecoder();

    private final KeyRing keys;

    public FieldCipher(KeyRing keys) {
        this.keys = keys;
    }

    public String encrypt(String plaintext, String aad) {
        if (plaintext == null) return null;
        try {
            byte[] iv = new byte[12];
            RANDOM.nextBytes(iv);
            String kid = keys.activeKid();
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, keys.dataKey(kid), new GCMParameterSpec(128, iv));
            c.updateAAD(aad(kid, aad));
            byte[] ct = c.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            return "v1." + kid + "." + ENC.encodeToString(HybridKem.concat(iv, ct));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("encrypt failed", e);
        }
    }

    public String decrypt(String stored, String aad) {
        if (stored == null) return null;
        String[] parts = stored.split("\\.", 3);
        if (parts.length != 3 || !"v1".equals(parts[0])) throw new IllegalStateException("not an encrypted value");
        try {
            byte[] all = DEC.decode(parts[2]);
            if (all.length < 12 + 16) throw new IllegalStateException("ciphertext too short");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, keys.dataKey(parts[1]), new GCMParameterSpec(128, all, 0, 12));
            c.updateAAD(aad(parts[1], aad));
            return new String(c.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("decrypt failed", e); // 위변조·다른 칸·모르는 키
        }
    }

    /** 지금 쓰는 키로 다시 잠근다. 이미 그 키로 잠긴 값은 그대로 돌려준다. */
    public String reencrypt(String stored, String aad) {
        if (stored == null || stored.startsWith("v1." + keys.activeKid() + ".")) return stored;
        return encrypt(decrypt(stored, aad), aad);
    }

    private static byte[] aad(String kid, String field) {
        return ("v1|" + kid + "|" + field).getBytes(StandardCharsets.UTF_8);
    }
}
