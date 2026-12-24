package kr.happiness.discovery.common;

import jakarta.servlet.http.HttpServletRequest;

/** 프록시 뒤에서는 플랫폼이 덮어쓰는 헤더만 믿는다. 기본은 소켓 주소(위조 불가). */
public final class ClientIp {
    private ClientIp() {}

    public static String of(HttpServletRequest req, String trustedHeader) {
        if (trustedHeader != null && !trustedHeader.isBlank()) {
            String v = req.getHeader(trustedHeader);
            if (v != null && !v.isBlank()) return v.split(",")[0].trim();
        }
        return req.getRemoteAddr();
    }
}
