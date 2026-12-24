package kr.happiness.discovery.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** 인앱 알림(푸시·메일 발송은 하지 않음 — 해피니스 알림함이 읽어 갈 자리). */
@Entity
@Table(name = "notifications")
public class Notification {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "recipient_member_id", nullable = false)
    private Long recipientMemberId;

    @Column(name = "booking_id", nullable = false)
    private Long bookingId;

    @Column(nullable = false, length = 40)
    private String type;

    @Column(nullable = false, length = 300)
    private String message;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "read_at")
    private Instant readAt;

    protected Notification() {}

    public Notification(Long recipientMemberId, Long bookingId, String type, String message) {
        this.recipientMemberId = recipientMemberId;
        this.bookingId = bookingId;
        this.type = type;
        this.message = message.length() > 300 ? message.substring(0, 300) : message;
    }

    public Long getId() { return id; }
    public Long getRecipientMemberId() { return recipientMemberId; }
    public Long getBookingId() { return bookingId; }
    public String getType() { return type; }
    public String getMessage() { return message; }
    public Instant getCreatedAt() { return createdAt; }
}
