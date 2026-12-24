package kr.happiness.discovery.crypto;

import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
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

    /** kem.removable: 데이터 키를 새 키로 다시 감싸 치워도 되는 옛 KEM 키(x25519·mlkem의 .key와 .pub). */
    public record KemStatus(String active, List<String> removable) {}

    public record RotationStatus(KeyRotationService.Status data, KeyRotationService.SigningStatus signing, KemStatus kem) {}

    /** 관리자: 키 교체가 끝났는지, 옛 키를 치워도 되는지. 키 값은 담지 않는다. */
    @GetMapping("/api/admin/crypto/keys")
    public RotationStatus rotationStatus() {
        return new RotationStatus(rotation.status(), rotation.signingStatus(), new KemStatus(keys.kemKid(), keys.retiredKemKids()));
    }

    @GetMapping("/api/security/keys")
    public Map<String, Object> keys() {
        Base64.Encoder b64 = Base64.getEncoder();
        return Map.of(
                "kid", keys.activeKid(),
                "signature", Map.of("alg", "ML-DSA-65", "kid", keys.signingKid(),
                        "publicKey", b64.encodeToString(keys.signing().getPublic().getEncoded()),
                        // 서명 앞의 키 id(v1.<id>.<서명>)로 고른다. 교체한 옛 키도 들어 있다.
                        "verifyKeys", keys.verifyKeys().entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey,
                                e -> b64.encodeToString(e.getValue().getEncoded())))),
                "kem", Map.of("alg", "X25519+ML-KEM-768 (HKDF-SHA256)", "kid", keys.kemKid(),
                        "x25519", b64.encodeToString(keys.x25519Public().getEncoded()),
                        "mlKem768", b64.encodeToString(keys.mlKemPublic().getEncoded())),
                "fieldCipher", "AES-256-GCM v1");
    }
}
