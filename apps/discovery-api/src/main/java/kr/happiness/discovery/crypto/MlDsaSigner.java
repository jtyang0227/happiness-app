package kr.happiness.discovery.crypto;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Signature;
import java.util.Base64;
import kr.happiness.discovery.outbox.EventSigner;
import kr.happiness.discovery.payment.ReceiptSigner;
import org.springframework.stereotype.Component;

/** ML-DSA-65(FIPS 204) 서명: 아웃박스 이벤트와 결제 영수증. 서명이 틀린 이벤트는 소비자가 DLT로 보낸다. */
@Component
public class MlDsaSigner implements EventSigner, ReceiptSigner {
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
            return Base64.getUrlEncoder().withoutPadding().encodeToString(s.sign());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("sign failed", e);
        }
    }

    @Override
    public boolean verify(String payload, String signature) {
        if (payload == null || signature == null) return false;
        try {
            Signature s = Signature.getInstance("ML-DSA");
            s.initVerify(keys.signing().getPublic());
            s.update(payload.getBytes(StandardCharsets.UTF_8));
            return s.verify(Base64.getUrlDecoder().decode(signature));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }
}
