package kr.happiness.discovery.anomaly;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * 합성 데이터로 잰 이상 탐지 성능(학습 시드 42, 평가 시드 7 — 서로 다른 표본).
 * 실제 운영 성능이 아니라 구현이 의도대로 동작하는지 보는 숫자다. 결과는 docs/EVAL.md.
 */
class AnomalyEvalTest {
    @Test
    void separatesAttacksFromNormalBookers() {
        double[][] base = AnomalyRiskAssessor.baseline(5000, 42);
        IsolationForest f = IsolationForest.fit(base, 300, 256, 42);
        int normal = 2000, attacks = 300;
        double recallAt98 = 0, fprAt98 = 1;
        for (double q : new double[] {0.95, 0.98, 0.99}) {
            double t = AnomalyRiskAssessor.thresholdAt(f, base, q);
            Random r = new Random(7);
            int fp = 0, tp = 0;
            for (int i = 0; i < normal; i++) if (f.score(BookingFeatures.normal(r)) > t) fp++;
            for (int i = 0; i < attacks; i++) if (f.score(BookingFeatures.attack(r)) > t) tp++;
            double recall = tp / (double) attacks, fpr = fp / (double) normal;
            System.out.printf("anomaly q=%.2f t=%.4f recall=%.3f fpr=%.4f precision=%.3f%n",
                    q, t, recall, fpr, tp / (double) Math.max(1, tp + fp));
            if (q == 0.98) { recallAt98 = recall; fprAt98 = fpr; }
        }
        assertThat(recallAt98).isGreaterThanOrEqualTo(0.8);
        assertThat(fprAt98).isLessThanOrEqualTo(0.03);
    }

    @Test
    void scoreIsDeterministicForSameSeed() {
        double[][] base = AnomalyRiskAssessor.baseline(1000, 1);
        double[] x = BookingFeatures.vector(10, 12, 1, 0, 2);
        assertThat(IsolationForest.fit(base, 50, 256, 9).score(x)).isEqualTo(IsolationForest.fit(base, 50, 256, 9).score(x));
    }

    @Test
    void obviousBurstScoresHigherThanTypicalBooker() {
        IsolationForest f = IsolationForest.fit(AnomalyRiskAssessor.baseline(5000, 42), 300, 256, 42);
        assertThat(f.score(BookingFeatures.vector(15, 18, 1, 0, 3))).isGreaterThan(f.score(BookingFeatures.vector(0, 0, 0, 0, 30)));
    }
}
