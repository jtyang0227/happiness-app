package kr.happiness.discovery.booking;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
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

@Entity
@Table(name = "bookings")
public class Booking {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "photographer_id", nullable = false)
    private Long photographerId;

    @Column(name = "member_id", nullable = false)
    private Long memberId;

    @Column(name = "slot_start", nullable = false)
    private Instant slotStart;

    @Column(name = "slot_end", nullable = false)
    private Instant slotEnd;

    @Column(name = "occupied_until", nullable = false)
    private Instant occupiedUntil;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private BookingStatus status;

    @Column(nullable = false)
    private int amount;

    @Convert(converter = kr.happiness.discovery.crypto.EncryptedClientField.class)
    @Column(name = "client_name", nullable = false)
    private String clientName;

    @Convert(converter = kr.happiness.discovery.crypto.EncryptedClientField.class)
    @Column(name = "client_contact", nullable = false)
    private String clientContact;

    @Column(name = "payment_due_at")
    private Instant paymentDueAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "refund_rate")
    private Integer refundRate;

    /** 확정 뒤 일정을 바꾼 적이 있으면 그때의 환불률. 먼 날로 옮긴 뒤 취소해 더 많이 돌려받는 일을 막는다. */
    @Column(name = "refund_rate_cap")
    private Integer refundRateCap;

    @Version
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected Booking() {}

    public Booking(Long photographerId, Long memberId, Instant slotStart, Instant slotEnd, Instant occupiedUntil,
                   int amount, String clientName, String clientContact, BookingStatus initial) {
        this.photographerId = photographerId;
        this.memberId = memberId;
        this.slotStart = slotStart;
        this.slotEnd = slotEnd;
        this.occupiedUntil = occupiedUntil;
        this.amount = amount;
        this.clientName = clientName;
        this.clientContact = clientContact;
        this.status = initial;
    }

    public void moveTo(BookingStatus next) {
        if (!status.canMoveTo(next)) {
            throw ApiException.conflict("지금 상태(" + status + ")에서는 " + next + "(으)로 바꿀 수 없어요.");
        }
        this.status = next;
        if (next != BookingStatus.PAYMENT_PENDING) this.paymentDueAt = null;
    }

    public void awaitPayment(Instant dueAt) {
        moveTo(BookingStatus.PAYMENT_PENDING);
        this.paymentDueAt = dueAt;
    }

    public void cancel(Instant at, Integer refundRate) {
        moveTo(BookingStatus.CANCELLED);
        this.cancelledAt = at;
        this.refundRate = refundRate;
    }

    public void reschedule(Instant start, Instant end, Instant occupied, Instant now) {
        if (status == BookingStatus.CONFIRMED) this.refundRateCap = refundRateAt(now);
        this.slotStart = start;
        this.slotEnd = end;
        this.occupiedUntil = occupied;
    }

    /** 취소 환불률 = 지금 규칙과, 일정 변경 때 남긴 상한 중 낮은 쪽. */
    public int refundRateAt(Instant now) {
        int rate = RefundPolicy.ratePercent(now, slotStart);
        return refundRateCap == null ? rate : Math.min(rate, refundRateCap);
    }

    @PreUpdate
    void touch() { updatedAt = Instant.now(); }

    public Long getId() { return id; }
    public Long getPhotographerId() { return photographerId; }
    public Long getMemberId() { return memberId; }
    public Instant getSlotStart() { return slotStart; }
    public Instant getSlotEnd() { return slotEnd; }
    public Instant getOccupiedUntil() { return occupiedUntil; }
    public BookingStatus getStatus() { return status; }
    public int getAmount() { return amount; }
    public String getClientName() { return clientName; }
    public String getClientContact() { return clientContact; }
    public Instant getPaymentDueAt() { return paymentDueAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getCancelledAt() { return cancelledAt; }
    public Integer getRefundRate() { return refundRate; }
}
