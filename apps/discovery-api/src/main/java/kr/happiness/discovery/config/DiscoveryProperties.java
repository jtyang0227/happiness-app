package kr.happiness.discovery.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "discovery")
public record DiscoveryProperties(Jwt jwt, Ai ai, Search search, Booking booking, Crypto crypto, Anomaly anomaly,
                                  String trustedIpHeader) {
    public record Jwt(String secret) {}

    /** provider=gemini면 Gemini 무료 등급, 키가 없거나 disabled면 로컬 해시 임베딩·규칙 답. */
    public record Ai(boolean disabled, String apiKey, String baseUrl, String embeddingModel, String chatModel,
                     int timeoutSeconds) {}

    public record Search(int askPerMinute, int searchPerMinute) {}

    public record Booking(int paymentHoldMinutes, String zone) {}

    /** keyDir가 비어 있으면 메모리 키(시험용). 운영은 환경 변수의 base64 키. */
    /** 키 id 셋: activeKid=데이터 키, signingKid=ML-DSA 서명 키, kemKid=데이터 키를 감싸는 X25519+ML-KEM 키. */
    public record Crypto(String keyDir, String activeKid, String signingKid, String kemKid) {}

    /** baselineQuantile: 평소 모습 점수의 이 분위수를 넘으면 보류(0.98 = 평소 예약자의 약 2%가 확인 대상). */
    public record Anomaly(double baselineQuantile, int trees, int sampleSize, long seed) {}
}
