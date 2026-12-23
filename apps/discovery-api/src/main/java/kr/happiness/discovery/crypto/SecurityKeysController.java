package kr.happiness.discovery.crypto;

import java.util.Base64;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 밖으로는 공개키만 내보낸다(영수증·이벤트 서명을 밖에서 검증하거나, 클라이언트가 ML-KEM으로 캡슐화할 때). */
@RestController
public class SecurityKeysController {
    private final KeyRing keys;
    private final KeyRotationService rotation;

    public SecurityKeysController(KeyRing keys, KeyRotationService rotation) {
        this.keys = keys;
        this.rotation = rotation;
    }

    /** 관리자: 키 교체가 끝났는지, 옛 키를 치워도 되는지. 키 값은 담지 않는다. */
    @GetMapping("/api/admin/crypto/keys")
    public KeyRotationService.Status rotationStatus() {
        return rotation.status();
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
