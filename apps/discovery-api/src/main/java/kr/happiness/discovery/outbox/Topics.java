package kr.happiness.discovery.outbox;

public final class Topics {
    private Topics() {}

    public static final String BOOKING_REQUESTED = "booking.requested";
    public static final String BOOKING_CONFIRMED = "booking.confirmed";
    public static final String BOOKING_CANCELLED = "booking.cancelled";
    public static final String BOOKING_EXPIRED = "booking.expired";
    public static final String BOOKING_RESCHEDULED = "booking.rescheduled";
    public static final String BOOKING_HELD = "booking.held";
    public static final String PAYMENT_COMPLETED = "payment.completed";
    public static final String PAYMENT_FAILED = "payment.failed";
    public static final String PAYMENT_REFUNDED = "payment.refunded";

    public static final String HEADER_EVENT_ID = "event-id";
    public static final String HEADER_EVENT_TYPE = "event-type";
    public static final String HEADER_SIGNATURE = "signature";
}
