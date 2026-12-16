package kr.happiness.discovery.booking;

import kr.happiness.discovery.notification.NotificationService;
import kr.happiness.discovery.outbox.EventEnvelope;
import kr.happiness.discovery.outbox.EventReader;
import kr.happiness.discovery.outbox.ProcessedEventGuard;
import kr.happiness.discovery.outbox.Topics;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Kafka 소비자 3개(결제·예약·알림). 한 서버 안에 있지만 소비자 그룹이 달라 나중에 서비스를 나눠도 그대로 옮길 수 있다.
 * 처리와 processed_events 기록이 같은 트랜잭션 → 같은 이벤트가 두 번 와도 한 번만 반영된다.
 */
@Component
public class BookingEventHandlers {
    private final EventReader reader;
    private final ProcessedEventGuard guard;
    private final BookingService bookings;
    private final NotificationService notifications;

    public BookingEventHandlers(EventReader reader, ProcessedEventGuard guard, BookingService bookings, NotificationService notifications) {
        this.reader = reader;
        this.guard = guard;
        this.bookings = bookings;
        this.notifications = notifications;
    }

    @KafkaListener(topics = Topics.BOOKING_REQUESTED, groupId = "payment")
    @Transactional
    public void onBookingRequested(ConsumerRecord<String, String> record) {
        EventEnvelope e = reader.read(record);
        if (!guard.firstTime(e.eventId(), "payment")) return;
        bookings.openPayment(e.bookingId());
    }

    @KafkaListener(topics = {Topics.PAYMENT_COMPLETED, Topics.PAYMENT_FAILED}, groupId = "booking")
    @Transactional
    public void onPayment(ConsumerRecord<String, String> record) {
        EventEnvelope e = reader.read(record);
        if (!guard.firstTime(e.eventId(), "booking")) return;
        if (Topics.PAYMENT_COMPLETED.equals(e.type())) bookings.onPaymentCompleted(e.bookingId());
        else bookings.onPaymentFailed(e.bookingId());
    }

    @KafkaListener(topics = {Topics.BOOKING_CONFIRMED, Topics.BOOKING_CANCELLED, Topics.BOOKING_EXPIRED,
            Topics.BOOKING_RESCHEDULED, Topics.PAYMENT_REFUNDED}, groupId = "notification")
    @Transactional
    public void onNotify(ConsumerRecord<String, String> record) {
        EventEnvelope e = reader.read(record);
        if (!guard.firstTime(e.eventId(), "notification")) return;
        switch (e.type()) {
            case Topics.BOOKING_CONFIRMED -> notifications.notifyBoth(e.bookingId(), "BOOKING_CONFIRMED",
                    "촬영 예약이 확정됐어요.", "새 촬영 예약이 확정됐어요. 일정을 확인해 주세요.");
            case Topics.BOOKING_CANCELLED -> notifications.notifyBoth(e.bookingId(), "BOOKING_CANCELLED",
                    "예약이 취소됐어요.", "예약 하나가 취소됐어요.");
            case Topics.BOOKING_EXPIRED -> notifications.notifyBoth(e.bookingId(), "BOOKING_EXPIRED",
                    "결제 시간이 지나 예약이 풀렸어요. 다시 예약해 주세요.", "결제되지 않은 예약 요청이 풀렸어요.");
            case Topics.BOOKING_RESCHEDULED -> notifications.notifyBoth(e.bookingId(), "BOOKING_RESCHEDULED",
                    "촬영 일정이 바뀌었어요.", "촬영 일정이 바뀌었어요. 새 일정을 확인해 주세요.");
            case Topics.PAYMENT_REFUNDED -> notifications.notifyBoth(e.bookingId(), "PAYMENT_REFUNDED",
                    "결제가 늦게 도착해 전액 환불했어요.", "늦게 도착한 결제를 환불했어요.");
            default -> { }
        }
    }
}
