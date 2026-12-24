package kr.happiness.discovery.booking;

import java.time.Instant;
import kr.happiness.discovery.payment.Payment;

/** 응답용. 연락처는 본인 화면에서도 가려서 보여 준다(저장은 암호화, 4단계). */
public record BookingView(long id, long photographerId, Instant slotStart, Instant slotEnd, String status, int amount,
                          String clientName, String clientContactMasked, Instant paymentDueAt, PaymentView payment,
                          Integer refundRate) {
    public record PaymentView(long id, String status, int amount, int refundAmount) {}

    public static BookingView of(Booking b, Payment p) {
        return new BookingView(b.getId(), b.getPhotographerId(), b.getSlotStart(), b.getSlotEnd(), b.getStatus().name(),
                b.getAmount(), b.getClientName(), mask(b.getClientContact()), b.getPaymentDueAt(),
                p == null ? null : new PaymentView(p.getId(), p.getStatus().name(), p.getAmount(), p.getRefundAmount()),
                b.getRefundRate());
    }

    static String mask(String contact) {
        if (contact == null || contact.length() < 4) return "****";
        int at = contact.indexOf('@');
        if (at > 0) return contact.charAt(0) + "***" + contact.substring(at);
        return contact.substring(0, Math.min(3, contact.length())) + "-****-" + contact.substring(contact.length() - 4);
    }
}
