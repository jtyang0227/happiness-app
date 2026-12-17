package kr.happiness.discovery.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class BookingRulesTest {
    @Test
    void refund_tiers() {
        Instant now = Instant.parse("2026-12-01T00:00:00Z");
        assertThat(RefundPolicy.ratePercent(now, now.plus(Duration.ofDays(7)))).isEqualTo(100);
        assertThat(RefundPolicy.ratePercent(now, now.plus(Duration.ofDays(7)).minusSeconds(1))).isEqualTo(50);
        assertThat(RefundPolicy.ratePercent(now, now.plus(Duration.ofDays(3)))).isEqualTo(50);
        assertThat(RefundPolicy.ratePercent(now, now.plus(Duration.ofDays(3)).minusSeconds(1))).isZero();
        assertThat(RefundPolicy.refundAmount(333_333, 50)).isEqualTo(166_666);
    }

    @Test
    void masking() {
        assertThat(BookingView.mask("010-1234-5678")).isEqualTo("010-****-5678");
        assertThat(BookingView.mask("hong@example.com")).isEqualTo("h***@example.com");
    }
}
