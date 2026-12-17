package kr.happiness.discovery.crypto;

import java.util.Base64;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 공개키만 내보낸다(영수증·이벤트 서명을 밖에서 검증하거나, 클라이언트가 ML-KEM으로 캡슐화할 때). */
@RestController
public class SecurityKeysController {
    private final KeyRing keys;

    public SecurityKeysController(KeyRing keys) {
        this.keys = keys;
    }

    @GetMapping("/api/security/keys")
    public Map<String, Object> keys() {
        Base64.Encoder b64 = Base64.getEncoder();
        return Map.of(
                "kid", keys.activeKid(),
                "signature", Map.of("alg", "ML-DSA-65", "publicKey", b64.encodeToString(keys.signing().getPublic().getEncoded())),
                "kem", Map.of("alg", "X25519+ML-KEM-768 (HKDF-SHA256)",
                        "x25519", b64.encodeToString(keys.x25519Public().getEncoded()),
                        "mlKem768", b64.encodeToString(keys.mlKemPublic().getEncoded())),
                "fieldCipher", "AES-256-GCM v1");
    }
}
