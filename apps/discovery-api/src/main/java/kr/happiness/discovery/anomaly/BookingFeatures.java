package kr.happiness.discovery.anomaly;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;

/**
 * 예약 요청 특징 5개(개인정보 없음, 숫자만). 개수는 log1p로 눌러 몇 건 차이가 과하게 커지지 않게 한다.
 * 학습용 "평소 모습"은 실제 운영 데이터가 없어 규칙으로 만든 합성 분포다 — 운영에서는 실제 기록으로 다시 학습해야 한다.
 */
public final class BookingFeatures {
    public static final String[] NAMES = {"requests1h", "requests24h", "photographers24h", "cancelled30d", "leadDays"};

    private BookingFeatures() {}

    public static double[] vector(long req1h, long req24h, long photographers24h, long cancelled30d, double leadDays) {
        return new double[] {Math.log1p(req1h), Math.log1p(req24h), Math.log1p(photographers24h), Math.log1p(cancelled30d),
                Math.log1p(Math.max(0, leadDays))};
    }

    public static Map<String, Double> named(long req1h, long req24h, long photographers24h, long cancelled30d, double leadDays) {
        Map<String, Double> m = new LinkedHashMap<>();
        m.put(NAMES[0], (double) req1h);
        m.put(NAMES[1], (double) req24h);
        m.put(NAMES[2], (double) photographers24h);
        m.put(NAMES[3], (double) cancelled30d);
        m.put(NAMES[4], Math.round(leadDays * 10) / 10.0);
        return m;
    }

    /** 평범한 예약자: 하루 0~2건, 작가 1~2명, 취소 0~1건, 3~90일 뒤 촬영. */
    public static double[] normal(Random r) {
        long d24 = r.nextDouble() < 0.7 ? 0 : 1 + r.nextInt(2);
        long h1 = d24 == 0 ? 0 : (r.nextDouble() < 0.5 ? 0 : 1);
        long ph = d24 == 0 ? 0 : Math.min(d24, 1 + (r.nextDouble() < 0.2 ? 1 : 0));
        long cancelled = r.nextDouble() < 0.85 ? 0 : 1;
        double lead = 3 + r.nextDouble() * 87;
        return vector(h1, d24, ph, cancelled, lead);
    }

    /** 시험용 공격 3종: 좌석 몰아잡기, 여러 작가 훑기, 잡았다 놓기 반복. */
    public static double[] attack(Random r) {
        return switch (r.nextInt(3)) {
            case 0 -> { long h = 6 + r.nextInt(15); yield vector(h, h + r.nextInt(5), 1 + r.nextInt(2), r.nextInt(2), 1 + r.nextDouble() * 20); }
            case 1 -> { long d = 5 + r.nextInt(10); yield vector(1 + r.nextInt(4), d, d, r.nextInt(3), 2 + r.nextDouble() * 60); }
            default -> vector(r.nextInt(3), 2 + r.nextInt(4), 1 + r.nextInt(3), 5 + r.nextInt(10), 1 + r.nextDouble() * 10);
        };
    }
}
