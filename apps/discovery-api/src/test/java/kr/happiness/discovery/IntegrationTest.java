package kr.happiness.discovery;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * 통합 시험 공통. 기본은 Testcontainers(pgvector/pgvector:pg17 + apache/kafka).
 * 이미 떠 있는 DB·Kafka를 쓰려면 DISCOVERY_TEST_DB_URL(·_USER·_PASSWORD), DISCOVERY_TEST_KAFKA를 넘긴다(Docker Hub 제한 등).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("test")
public abstract class IntegrationTest {
    public static final String JWT_SECRET = "test-secret-0123456789abcdef0123456789abcdef";

    private static final String DB_URL = System.getenv("DISCOVERY_TEST_DB_URL");
    private static final String KAFKA = System.getenv("DISCOVERY_TEST_KAFKA");

    static PostgreSQLContainer postgres;
    static KafkaContainer kafka;

    static {
        if (DB_URL == null) {
            postgres = new PostgreSQLContainer(DockerImageName.parse("pgvector/pgvector:pg17").asCompatibleSubstituteFor("postgres"));
            postgres.start();
        }
        if (KAFKA == null) {
            kafka = new KafkaContainer(DockerImageName.parse("apache/kafka:3.9.1"));
            kafka.start();
        }
    }

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        if (DB_URL != null) {
            r.add("spring.datasource.url", () -> DB_URL);
            r.add("spring.datasource.username", () -> env("DISCOVERY_TEST_DB_USER", "discovery"));
            r.add("spring.datasource.password", () -> env("DISCOVERY_TEST_DB_PASSWORD", "discovery"));
        } else {
            r.add("spring.datasource.url", postgres::getJdbcUrl);
            r.add("spring.datasource.username", postgres::getUsername);
            r.add("spring.datasource.password", postgres::getPassword);
        }
        r.add("spring.kafka.bootstrap-servers", () -> KAFKA != null ? KAFKA : kafka.getBootstrapServers());
        r.add("discovery.jwt.secret", () -> JWT_SECRET);
        r.add("discovery.crypto.rotate-initial-delay-ms", () -> "3600000"); // 시험이 직접 부른다
    }

    private static String env(String k, String d) {
        String v = System.getenv(k);
        return v == null ? d : v;
    }

    /** 해피니스 API가 발급하는 것과 같은 형태(sub=회원 id, type=ACCESS)의 토큰. */
    public static String token(long memberId) {
        return token(memberId, "US");
    }

    public static String token(long memberId, String role) {
        return token(memberId, role, "ACCESS");
    }

    public static String token(long memberId, String role, String type) {
        var encoder = NimbusJwtEncoder.withSecretKey(new SecretKeySpec(JWT_SECRET.getBytes(), "HmacSHA256")).build();
        var claims = JwtClaimsSet.builder().subject(String.valueOf(memberId)).issuedAt(Instant.now())
                .expiresAt(Instant.now().plus(30, ChronoUnit.MINUTES)).claims(c -> c.putAll(Map.of("role", role, "type", type))).build();
        return "Bearer " + encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }
}
