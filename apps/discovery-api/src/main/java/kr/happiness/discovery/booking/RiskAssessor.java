package kr.happiness.discovery.booking;

import java.time.Instant;
import java.util.Map;

/** 예약 요청의 이상 여부 판단(4단계: Isolation Forest). 자동 거절하지 않고 보류만 권한다. */
public interface RiskAssessor {
    record Assessment(double score, boolean hold, Map<String, Double> features) {}

    Assessment assess(long memberId, long photographerId, Instant slotStart, int amount);
}
