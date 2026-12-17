package kr.happiness.discovery.outbox;

/** 이벤트 본문 서명·검증. 4단계에서 ML-DSA-65 구현으로 바뀐다. */
public interface EventSigner {
    /** 서명(base64url). */
    String sign(String payload);

    /** 서명이 맞으면 true. */
    boolean verify(String payload, String signature);
}
