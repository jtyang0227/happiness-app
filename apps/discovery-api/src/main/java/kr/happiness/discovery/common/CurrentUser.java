package kr.happiness.discovery.common;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

/** JWT subject = 해피니스 회원 id. 요청 본문의 memberId는 믿지 않는다(IDOR). */
public final class CurrentUser {
    private CurrentUser() {}

    public static long memberId() {
        return jwt().map(j -> {
            try {
                return Long.parseLong(j.getSubject());
            } catch (NumberFormatException e) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
            }
        }).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요."));
    }

    public static boolean isAdmin() {
        return jwt().map(CurrentUser::isAdmin).orElse(false);
    }

    /** 해피니스 토큰의 role은 회원 권한 코드다(관리자 = WM·SA, 일반 = US). */
    public static boolean isAdmin(Jwt token) {
        String role = token.getClaimAsString("role");
        return "WM".equals(role) || "SA".equals(role);
    }

    private static java.util.Optional<Jwt> jwt() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof Jwt j ? java.util.Optional.of(j) : java.util.Optional.empty();
    }
}
