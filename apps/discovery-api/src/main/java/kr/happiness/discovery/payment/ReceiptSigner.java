package kr.happiness.discovery.payment;

/** 결제 영수증 서명(4단계 ML-DSA-65). 영수증을 받은 쪽이 공개키로 위조 여부를 확인할 수 있다. */
public interface ReceiptSigner {
    String sign(String receiptJson);
}
