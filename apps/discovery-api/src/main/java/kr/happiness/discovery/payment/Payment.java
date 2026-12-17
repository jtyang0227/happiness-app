package kr.happiness.discovery.payment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import kr.happiness.discovery.common.ApiException;

/** 모의 결제(진짜 PG 없음). 결제 확정은 멱등 키 하나로 한 번만. */
@Entity
@Table(name = "payments")
public class Payment {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "booking_id", nullable = false, unique = true)
    private Long bookingId;

    @Column(nullable = false)
    private int amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentStatus status = PaymentStatus.PENDING;

    @Column(name = "confirm_idempotency_key", unique = true, length = 80)
    private String confirmIdempotencyKey;

    @Column(name = "refund_amount", nullable = false)
    private int refundAmount;

    private String receipt;

    @Column(name = "receipt_signature")
    private String receiptSignature;

    @Version
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected Payment() {}

    public Payment(Long bookingId, int amount) {
        this.bookingId = bookingId;
        this.amount = amount;
    }

    public void settle(boolean success, String idempotencyKey) {
        if (status != PaymentStatus.PENDING) throw ApiException.conflict("이미 처리된 결제예요.");
        this.status = success ? PaymentStatus.COMPLETED : PaymentStatus.FAILED;
        this.confirmIdempotencyKey = idempotencyKey;
    }

    public void attachReceipt(String receipt, String signature) {
        this.receipt = receipt;
        this.receiptSignature = signature;
    }

    public void cancelPending() {
        if (status == PaymentStatus.PENDING) status = PaymentStatus.CANCELLED;
    }

    public void refund(int refundAmount) {
        if (status != PaymentStatus.COMPLETED) throw ApiException.conflict("완료된 결제만 환불할 수 있어요.");
        this.refundAmount = Math.clamp(refundAmount, 0, amount);
        this.status = PaymentStatus.REFUNDED;
    }

    @PreUpdate
    void touch() { updatedAt = Instant.now(); }

    public Long getId() { return id; }
    public Long getBookingId() { return bookingId; }
    public int getAmount() { return amount; }
    public PaymentStatus getStatus() { return status; }
    public String getConfirmIdempotencyKey() { return confirmIdempotencyKey; }
    public int getRefundAmount() { return refundAmount; }
    public String getReceipt() { return receipt; }
    public String getReceiptSignature() { return receiptSignature; }
}
