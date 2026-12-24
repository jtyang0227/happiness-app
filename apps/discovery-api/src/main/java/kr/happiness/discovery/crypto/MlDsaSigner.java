package kr.happiness.discovery.crypto;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.PublicKey;
import java.security.Signature;
import java.util.Base64;
import kr.happiness.discovery.outbox.EventSigner;
import kr.happiness.discovery.payment.ReceiptSigner;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * ML-DSA-65(FIPS 204) 서명: 아웃박스 이벤트와 결제 영수증. 서명이 틀린 이벤트는 소비자가 DLT로 보낸다.
 * 형식 v1.&lt;서명 키 id&gt;.&lt;서명&gt; — 키를 교체한 뒤에도 어느 공개키로 볼지 안다. id가 없는 옛 서명은 첫 키(s1)로 본다.
 */
@Component
public class MlDsaSigner implements EventSigner, ReceiptSigner {
    private static final Logger log = LoggerFactory.getLogger(MlDsaSigner.class);

    private final KeyRing keys;

    public MlDsaSigner(KeyRing keys) {
        this.keys = keys;
    }

    @Override
    public String sign(String payload) {
        try {
            Signature s = Signature.getInstance("ML-DSA");
            s.initSign(keys.signing().getPrivate());
            s.update(payload.getBytes(StandardCharsets.UTF_8));
            return "v1." + keys.signingKid() + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(s.sign());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("sign failed", e);
        }
    }

    @Override
    public boolean verify(String payload, String signature) {
        if (payload == null || signature == null) return false;
        String kid = KeyRing.FIRST_SIGNING_KID;
        String value = signature;
        if (signature.indexOf('.') >= 0) {
            String[] parts = signature.split("\\.", -1);
            if (parts.length != 3 || !parts[0].equals("v1") || !parts[1].matches(KeyRing.KID_PATTERN)) return false;
            kid = parts[1];
            value = parts[2];
        }
        PublicKey key = keys.verifyKeys().get(kid);
        if (key == null) {
            log.warn("crypto: no public key for signing kid={}", kid);
            return false;
        }
        try {
            Signature s = Signature.getInstance("ML-DSA");
            s.initVerify(key);
            s.update(payload.getBytes(StandardCharsets.UTF_8));
            return s.verify(Base64.getUrlDecoder().decode(value));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }
}
