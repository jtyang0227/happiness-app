package kr.happiness.discovery.anomaly;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Random;
import kr.happiness.discovery.booking.BookingRepository;
import kr.happiness.discovery.booking.RiskAssessor;
import kr.happiness.discovery.config.DiscoveryProperties;
import org.springframework.stereotype.Component;

/** 점수가 기준 이상이면 HELD_FOR_REVIEW(관리자 확인). 자동 거절은 하지 않는다 — 모델은 제안만, 결정은 사람. */
@Component
public class AnomalyRiskAssessor implements RiskAssessor {
    private final BookingRepository bookings;
    private final Clock clock;
    private final double threshold;
    private final IsolationForest forest;

    public AnomalyRiskAssessor(BookingRepository bookings, Clock clock, DiscoveryProperties props) {
        this.bookings = bookings;
        this.clock = clock;
        var a = props.anomaly();
        double[][] base = baseline(5000, a.seed());
        this.forest = IsolationForest.fit(base, a.trees(), a.sampleSize(), a.seed());
        this.threshold = thresholdAt(forest, base, a.baselineQuantile());
    }

    /** 점수 기준을 고정 숫자 대신 "평소 모습의 분위수"로 정한다 → 특징을 바꿔도 보류 비율이 예측 가능하다. */
    static double thresholdAt(IsolationForest forest, double[][] base, double quantile) {
        double[] s = new double[base.length];
        for (int i = 0; i < base.length; i++) s[i] = forest.score(base[i]);
        java.util.Arrays.sort(s);
        return s[Math.min(s.length - 1, (int) (quantile * s.length))];
    }

    double threshold() { return threshold; }

    static double[][] baseline(int n, long seed) {
        Random r = new Random(seed);
        double[][] data = new double[n][];
        for (int i = 0; i < n; i++) data[i] = BookingFeatures.normal(r);
        return data;
    }

    @Override
    public Assessment assess(long memberId, long photographerId, Instant slotStart, int amount) {
        Instant now = clock.instant();
        long[] h1 = activity(memberId, now.minus(Duration.ofHours(1)));
        long[] d1 = activity(memberId, now.minus(Duration.ofDays(1)));
        long[] d30 = activity(memberId, now.minus(Duration.ofDays(30)));
        double lead = Duration.between(now, slotStart).toMinutes() / 1440.0;
        double score = forest.score(BookingFeatures.vector(h1[0], d1[0], d1[1], d30[2], lead));
        return new Assessment(score, score > threshold, BookingFeatures.named(h1[0], d1[0], d1[1], d30[2], lead));
    }

    private long[] activity(long memberId, Instant since) {
        List<Object[]> rows = bookings.recentActivity(memberId, since);
        Object[] r = rows.isEmpty() ? new Object[] {0L, 0L, 0L} : rows.get(0);
        return new long[] {((Number) r[0]).longValue(), ((Number) r[1]).longValue(), ((Number) r[2]).longValue()};
    }
}
