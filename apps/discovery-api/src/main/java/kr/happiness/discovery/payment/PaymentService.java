package kr.happiness.discovery.payment;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import kr.happiness.discovery.booking.Booking;
import kr.happiness.discovery.booking.BookingRepository;
import kr.happiness.discovery.booking.BookingStatus;
import kr.happiness.discovery.common.ApiException;
import kr.happiness.discovery.outbox.OutboxWriter;
import kr.happiness.discovery.outbox.Topics;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** 모의 결제 확정(웹훅 대용). 같은 Idempotency-Key 재요청은 같은 결과를 돌려준다. */
@Service
public class PaymentService {
    private final PaymentRepository payments;
    private final BookingRepository bookings;
    private final OutboxWriter outbox;
    private final ReceiptSigner signer;
    private final JsonMapper json;

    public PaymentService(PaymentRepository payments, BookingRepository bookings, OutboxWriter outbox, ReceiptSigner signer,
                          JsonMapper json) {
        this.payments = payments;
        this.bookings = bookings;
        this.outbox = outbox;
        this.signer = signer;
        this.json = json;
    }

    public record PaymentResult(long paymentId, long bookingId, String status, int amount, String receipt, String receiptSignature) {
        static PaymentResult of(Payment p) {
            return new PaymentResult(p.getId(), p.getBookingId(), p.getStatus().name(), p.getAmount(), p.getReceipt(), p.getReceiptSignature());
        }
    }

    @Transactional
    public PaymentResult confirm(long memberId, long paymentId, String idempotencyKey, boolean success) {
        if (idempotencyKey == null || idempotencyKey.isBlank() || idempotencyKey.length() > 80) {
            throw ApiException.badRequest("Idempotency-Key 헤더(1~80자)가 필요해요.");
        }
        Payment p = payments.findById(paymentId).orElseThrow(() -> ApiException.notFound("결제"));
        Booking b = bookings.findByIdAndMemberId(p.getBookingId(), memberId).orElseThrow(() -> ApiException.notFound("결제"));
        if (idempotencyKey.equals(p.getConfirmIdempotencyKey())) return PaymentResult.of(p); // 같은 요청 재시도
        if (b.getStatus() != BookingStatus.PAYMENT_PENDING && p.getStatus() == PaymentStatus.PENDING) {
            throw ApiException.conflict("결제할 수 있는 상태가 아니에요(" + b.getStatus() + ").");
        }
        p.settle(success, idempotencyKey);
        if (success) {
            Map<String, Object> receipt = new LinkedHashMap<>();
            receipt.put("paymentId", p.getId());
            receipt.put("bookingId", b.getId());
            receipt.put("amount", p.getAmount());
            receipt.put("currency", "KRW");
            receipt.put("paidAt", Instant.now().toString());
            String receiptJson = json.writeValueAsString(receipt);
            p.attachReceipt(receiptJson, signer.sign(receiptJson));
            outbox.write(Topics.PAYMENT_COMPLETED, b.getId(), Map.of("paymentId", p.getId(), "amount", p.getAmount()));
        } else {
            outbox.write(Topics.PAYMENT_FAILED, b.getId(), Map.of("paymentId", p.getId()));
        }
        payments.saveAndFlush(p); // 멱등 키 유니크 충돌을 이 트랜잭션 안에서 드러낸다(409)
        return PaymentResult.of(p);
    }
}
