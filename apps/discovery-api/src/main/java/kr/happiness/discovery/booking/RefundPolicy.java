package kr.happiness.discovery.booking;

import java.time.Duration;
import java.time.Instant;

/** 촬영 7일 이상 전 100%, 3일 이상 전 50%, 그 뒤 0%. */
public final class RefundPolicy {
    private RefundPolicy() {}

    public static int ratePercent(Instant now, Instant slotStart) {
        Duration left = Duration.between(now, slotStart);
        if (left.compareTo(Duration.ofDays(7)) >= 0) return 100;
        if (left.compareTo(Duration.ofDays(3)) >= 0) return 50;
        return 0;
    }

    public static int refundAmount(int paid, int ratePercent) {
        return (int) ((long) paid * ratePercent / 100);
    }
}
