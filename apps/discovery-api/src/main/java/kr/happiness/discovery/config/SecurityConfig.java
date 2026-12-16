package kr.happiness.discovery.config;

import java.nio.charset.StandardCharsets;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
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
                                        && "ADMIN".equals(j.getClaimAsString("role"))))
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o.jwt(j -> {}));
        return http.build();
    }

    /** 해피니스와 같은 HS256 비밀(JWT_SECRET)을 쓰면 해피니스 로그인 토큰을 그대로 받는다. */
    @Bean
    JwtDecoder jwtDecoder(DiscoveryProperties props) {
        byte[] secret = props.jwt().secret().getBytes(StandardCharsets.UTF_8);
        if (secret.length < 32) {
            throw new IllegalStateException("discovery.jwt.secret은 32바이트 이상이어야 해요.");
        }
        return NimbusJwtDecoder.withSecretKey(new SecretKeySpec(secret, "HmacSHA256"))
                .macAlgorithm(MacAlgorithm.HS256).build();
    }
}
