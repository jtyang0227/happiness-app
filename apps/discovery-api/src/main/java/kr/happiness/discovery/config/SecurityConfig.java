package kr.happiness.discovery.config;

import java.nio.charset.StandardCharsets;
import javax.crypto.spec.SecretKeySpec;
import kr.happiness.discovery.common.CurrentUser;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http.csrf(c -> c.disable()) // 쿠키 세션 없음, Bearer 토큰만
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/search", "/api/security/keys",
                                "/api/photographers/*/slots").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/search/ask").permitAll()
                        .requestMatchers("/api/admin/**").access((auth, ctx) -> new org.springframework.security.authorization.AuthorizationDecision(
                                auth.get().getPrincipal() instanceof org.springframework.security.oauth2.jwt.Jwt j
                                        && CurrentUser.isAdmin(j)))
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o.jwt(j -> {}));
        return http.build();
    }

    /**
     * 해피니스와 같은 비밀(JWT_SECRET)을 쓰면 해피니스 로그인 토큰을 그대로 받는다.
     * 해피니스는 비밀 길이로 알고리즘을 고르므로(64바이트 이상 HS512, 48 이상 HS384, 그 밖 HS256) 여기도 같은 규칙을 쓴다.
     * 14일짜리 재발급 토큰(type=REFRESH)도 같은 비밀로 서명되므로 type=ACCESS만 받는다.
     */
    @Bean
    JwtDecoder jwtDecoder(DiscoveryProperties props) {
        byte[] secret = props.jwt().secret().getBytes(StandardCharsets.UTF_8);
        if (secret.length < 32) {
            throw new IllegalStateException("discovery.jwt.secret은 32바이트 이상이어야 해요.");
        }
        MacAlgorithm alg = secret.length >= 64 ? MacAlgorithm.HS512 : secret.length >= 48 ? MacAlgorithm.HS384 : MacAlgorithm.HS256;
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(new SecretKeySpec(secret, "HmacSHA" + alg.getName().substring(2)))
                .macAlgorithm(alg).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithValidators(new JwtClaimValidator<Object>("type", "ACCESS"::equals)));
        return decoder;
    }
}
