package kr.happiness.discovery.common;

import java.time.DateTimeException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/** 모든 오류를 RFC 9457 ProblemDetail로. 4xx가 500으로 바뀌는 일이 없게 예상 가능한 예외를 전부 여기서 받는다. */
@RestControllerAdvice
public class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(ApiException.class)
    ProblemDetail api(ApiException e) {
        return ProblemDetail.forStatusAndDetail(e.status(), e.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail invalid(MethodArgumentNotValidException e) {
        var first = e.getBindingResult().getFieldErrors().stream().findFirst()
                .map(f -> f.getField() + ": " + f.getDefaultMessage()).orElse("입력값을 확인해 주세요.");
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, first);
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, MissingRequestHeaderException.class,
            HttpMessageNotReadableException.class, IllegalArgumentException.class, DateTimeException.class})
    ProblemDetail badRequest(Exception e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "입력값을 확인해 주세요.");
    }

    /** 부분 유니크 인덱스(이중 예약)·멱등 키 충돌 등 DB 제약 위반은 409. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    ProblemDetail integrity(DataIntegrityViolationException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "이미 처리됐거나 다른 예약과 겹쳐요.");
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ProblemDetail optimistic(ObjectOptimisticLockingFailureException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "다른 요청이 먼저 바꿨어요. 다시 시도해 주세요.");
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ProblemDetail> unknown(Exception e) {
        // 없는 경로 404, 다른 메서드 405, 빠진 파라미터 400처럼 스프링이 상태를 정한 예외는 그 상태 그대로.
        if (e instanceof ErrorResponse r && r.getStatusCode().is4xxClientError()) {
            return ResponseEntity.status(r.getStatusCode()).headers(r.getHeaders())
                    .body(ProblemDetail.forStatusAndDetail(r.getStatusCode(), "요청을 확인해 주세요."));
        }
        log.error("Unhandled exception: {}", e.getClass().getName(), e);
        return ResponseEntity.internalServerError()
                .body(ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, "서버 오류가 났어요."));
    }
}
