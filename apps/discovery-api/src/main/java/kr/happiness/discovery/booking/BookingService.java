package kr.happiness.discovery.booking;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import kr.happiness.discovery.common.ApiException;
import kr.happiness.discovery.config.DiscoveryProperties;
import kr.happiness.discovery.outbox.OutboxWriter;
import kr.happiness.discovery.outbox.Topics;
import kr.happiness.discovery.payment.Payment;
import kr.happiness.discovery.payment.PaymentRepository;
import kr.happiness.discovery.search.Photographer;
import kr.happiness.discovery.search.PhotographerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 예약의 모든 상태 변경. 바꿀 때마다 같은 트랜잭션에서 아웃박스 이벤트를 쓴다.
 * 요청 흐름: 요청(REQUESTED, 위험하면 HELD_FOR_REVIEW) → booking.requested → 결제 의도(PAYMENT_PENDING, 15분)
 *           → 결제 확정 → payment.completed → CONFIRMED → booking.confirmed → 알림.
 */
@Service
public class BookingService {
    private static final Logger log = LoggerFactory.getLogger(BookingService.class);

    private final BookingRepository bookings;
    private final PaymentRepository payments;
    private final PhotographerRepository photographers;
    private final SlotService slots;
    private final OutboxWriter outbox;
    private final RiskAssessor risk;
    private final Clock clock;
    private final Duration paymentHold;

    public BookingService(BookingRepository bookings, PaymentRepository payments, PhotographerRepository photographers,
                          SlotService slots, OutboxWriter outbox, RiskAssessor risk, Clock clock, DiscoveryProperties props) {
        this.bookings = bookings;
        this.payments = payments;
        this.photographers = photographers;
        this.slots = slots;
        this.outbox = outbox;
        this.risk = risk;
        this.clock = clock;
        this.paymentHold = Duration.ofMinutes(props.booking().paymentHoldMinutes());
    }

    @Transactional
    public BookingView request(long memberId, long photographerId, Instant slotStart, String clientName, String clientContact) {
        Photographer g = photographers.findById(photographerId).orElseThrow(() -> ApiException.notFound("작가"));
        if (g.getExternalMemberId() != null && g.getExternalMemberId() == memberId) throw ApiException.badRequest("내 촬영은 예약할 수 없어요.");
        SlotService.SlotWindow w = slots.validate(photographerId, slotStart, null);
        RiskAssessor.Assessment a = risk.assess(memberId, photographerId, slotStart, g.getBasePrice());
        BookingStatus initial = a.hold() ? BookingStatus.HELD_FOR_REVIEW : BookingStatus.REQUESTED;
        Booking b = bookings.saveAndFlush(new Booking(photographerId, memberId, w.start(), w.end(), w.occupiedUntil(),
                g.getBasePrice(), clientName, clientContact, initial));
        if (a.hold()) {
            log.info("booking held for review id={} score={}", b.getId(), String.format("%.3f", a.score()));
            outbox.write(Topics.BOOKING_HELD, b.getId(), Map.of("score", a.score(), "features", a.features()));
        } else {
            outbox.write(Topics.BOOKING_REQUESTED, b.getId(), Map.of("amount", b.getAmount()));
        }
        return BookingView.of(b, null);
    }

    @Transactional(readOnly = true)
    public BookingView get(long memberId, long bookingId) {
        Booking b = owned(memberId, bookingId);
        return BookingView.of(b, payments.findByBookingId(b.getId()).orElse(null));
    }

    @Transactional(readOnly = true)
    public List<BookingView> mine(long memberId) {
        return bookings.findTop50ByMemberIdOrderByCreatedAtDesc(memberId).stream()
                .map(b -> BookingView.of(b, payments.findByBookingId(b.getId()).orElse(null))).toList();
    }

    /** booking.requested 소비: 결제 의도 생성, 결제 대기 15분. */
    @Transactional
    public void openPayment(long bookingId) {
        Booking b = bookings.findById(bookingId).orElseThrow();
        if (b.getStatus() != BookingStatus.REQUESTED) return; // 그 사이 취소됨
        b.awaitPayment(clock.instant().plus(paymentHold));
        if (payments.findByBookingId(bookingId).isEmpty()) payments.save(new Payment(bookingId, b.getAmount()));
    }

    /** payment.completed 소비. 결제 대기가 이미 만료·취소됐으면 전액 환불(결제와 만료가 엇갈린 경우). */
    @Transactional
    public void onPaymentCompleted(long bookingId) {
        Booking b = bookings.findById(bookingId).orElseThrow();
        if (b.getStatus() == BookingStatus.PAYMENT_PENDING) {
            b.moveTo(BookingStatus.CONFIRMED);
            outbox.write(Topics.BOOKING_CONFIRMED, b.getId(), Map.of("slotStart", b.getSlotStart().toString()));
        } else if (b.getStatus() == BookingStatus.CANCELLED || b.getStatus() == BookingStatus.EXPIRED) {
            Payment p = payments.findByBookingId(bookingId).orElseThrow();
            p.refund(p.getAmount());
            outbox.write(Topics.PAYMENT_REFUNDED, b.getId(), Map.of("refundAmount", p.getAmount(), "reason", "LATE_PAYMENT"));
        }
    }

    @Transactional
    public void onPaymentFailed(long bookingId) {
        Booking b = bookings.findById(bookingId).orElseThrow();
        if (b.getStatus() == BookingStatus.PAYMENT_PENDING) {
            b.cancel(clock.instant(), null);
            outbox.write(Topics.BOOKING_CANCELLED, b.getId(), Map.of("reason", "PAYMENT_FAILED"));
        }
    }

    /** 본인 취소. 확정된 예약은 환불 규칙대로, 결제 전이면 그냥 취소. */
    @Transactional
    public BookingView cancel(long memberId, long bookingId) {
        Booking b = owned(memberId, bookingId);
        Payment p = payments.findByBookingId(b.getId()).orElse(null);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("reason", "CLIENT_CANCEL");
        if (b.getStatus() == BookingStatus.CONFIRMED) {
            int rate = RefundPolicy.ratePercent(clock.instant(), b.getSlotStart());
            b.cancel(clock.instant(), rate);
            if (p != null) {
                p.refund(RefundPolicy.refundAmount(p.getAmount(), rate));
                data.put("refundAmount", p.getRefundAmount());
            }
            data.put("refundRate", rate);
        } else {
            b.cancel(clock.instant(), null);
            if (p != null) p.cancelPending();
        }
        outbox.write(Topics.BOOKING_CANCELLED, b.getId(), data);
        return BookingView.of(b, p);
    }

    /** 일정 변경: 같은 행의 시간만 바꾼다 → 겹침은 DB 제외 제약이 같은 트랜잭션에서 판단(409). */
    @Transactional
    public BookingView reschedule(long memberId, long bookingId, Instant newStart) {
        Booking b = owned(memberId, bookingId);
        if (b.getStatus() != BookingStatus.CONFIRMED && b.getStatus() != BookingStatus.PAYMENT_PENDING) {
            throw ApiException.conflict("확정되거나 결제 대기 중인 예약만 일정을 바꿀 수 있어요.");
        }
        if (RefundPolicy.ratePercent(clock.instant(), b.getSlotStart()) == 0) {
            throw ApiException.conflict("촬영 3일 전부터는 일정을 바꿀 수 없어요. 작가에게 문의해 주세요.");
        }
        SlotService.SlotWindow w = slots.validate(b.getPhotographerId(), newStart, b.getId());
        Instant from = b.getSlotStart();
        b.reschedule(w.start(), w.end(), w.occupiedUntil());
        bookings.saveAndFlush(b);
        outbox.write(Topics.BOOKING_RESCHEDULED, b.getId(), Map.of("from", from.toString(), "to", w.start().toString()));
        return BookingView.of(b, payments.findByBookingId(b.getId()).orElse(null));
    }

    /** 결제 대기 만료(1분마다). 슬롯을 돌려준다. */
    @Transactional
    public int expirePaymentHolds() {
        List<Long> ids = bookings.lockExpiredPaymentHolds(clock.instant(), 200);
        for (Long id : ids) {
            Booking b = bookings.findById(id).orElseThrow();
            b.moveTo(BookingStatus.EXPIRED);
            payments.findByBookingId(id).ifPresent(Payment::cancelPending);
            outbox.write(Topics.BOOKING_EXPIRED, id, Map.of("reason", "PAYMENT_TIMEOUT"));
        }
        return ids.size();
    }

    /** 관리자: 이상 탐지로 보류된 예약 풀기/거절. */
    @Transactional
    public BookingView review(long bookingId, boolean approve) {
        Booking b = bookings.findById(bookingId).orElseThrow(() -> ApiException.notFound("예약"));
        if (b.getStatus() != BookingStatus.HELD_FOR_REVIEW) throw ApiException.conflict("보류된 예약이 아니에요.");
        if (approve) {
            b.moveTo(BookingStatus.REQUESTED);
            outbox.write(Topics.BOOKING_REQUESTED, b.getId(), Map.of("amount", b.getAmount(), "reviewed", true));
        } else {
            b.cancel(clock.instant(), null);
            outbox.write(Topics.BOOKING_CANCELLED, b.getId(), Map.of("reason", "REVIEW_REJECTED"));
        }
        log.info("booking review id={} approve={}", bookingId, approve);
        return BookingView.of(b, null);
    }

    private Booking owned(long memberId, long bookingId) {
        return bookings.findByIdAndMemberId(bookingId, memberId).orElseThrow(() -> ApiException.notFound("예약"));
    }
}
