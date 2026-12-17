package kr.happiness.discovery.common;

import org.springframework.http.HttpStatus;

/** 서비스가 던지는 예상된 오류. 메시지는 사용자에게 그대로 보이므로 개인정보를 넣지 않는다. */
public class ApiException extends RuntimeException {
    private final HttpStatus status;

    public ApiException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus status() { return status; }

    public static ApiException notFound(String what) { return new ApiException(HttpStatus.NOT_FOUND, what + "을(를) 찾을 수 없어요."); }
    public static ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT, message); }
    public static ApiException badRequest(String message) { return new ApiException(HttpStatus.BAD_REQUEST, message); }
    public static ApiException forbidden() { return new ApiException(HttpStatus.FORBIDDEN, "권한이 없어요."); }
}
