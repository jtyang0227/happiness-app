package kr.happiness.discovery.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Instant;
import java.util.Date;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

/** 해피니스 API(apps/api-rs/src/jwt.rs)가 비밀 길이별로 서명하는 토큰을 그대로 받는지. */
class JwtCompatibilityTest {
    private static JwtDecoder decoder(String secret) {
        return new SecurityConfig().jwtDecoder(
                new DiscoveryProperties(new DiscoveryProperties.Jwt(secret), null, null, null, null, null, null));
    }

    private static String sign(String secret, JWSAlgorithm alg, String type) throws Exception {
        var claims = new JWTClaimsSet.Builder().subject("7").claim("type", type)
                .expirationTime(Date.from(Instant.now().plusSeconds(600))).build();
        var jwt = new SignedJWT(new JWSHeader(alg), claims);
        jwt.sign(new MACSigner(secret));
        return jwt.serialize();
    }

    @ParameterizedTest
    @CsvSource({"32,HS256", "47,HS256", "48,HS384", "63,HS384", "64,HS512", "88,HS512"})
    void accepts_the_algorithm_happiness_picks_for_the_secret_length(int length, String alg) throws Exception {
        String secret = "k".repeat(length);
        assertThat(decoder(secret).decode(sign(secret, JWSAlgorithm.parse(alg), "ACCESS")).getSubject()).isEqualTo("7");
    }

    @Test
    void rejects_refresh_tokens_and_tokens_without_type() throws Exception {
        String secret = "k".repeat(64);
        for (String type : new String[] {"REFRESH", null}) {
            String token = sign(secret, JWSAlgorithm.HS512, type);
            assertThatThrownBy(() -> decoder(secret).decode(token)).isInstanceOf(JwtException.class);
        }
    }
}
