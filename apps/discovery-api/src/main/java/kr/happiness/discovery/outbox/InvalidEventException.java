package kr.happiness.discovery.outbox;

/** 서명이 틀리거나 형식이 깨진 이벤트. 다시 시도해도 같으므로 바로 DLT로. */
public class InvalidEventException extends RuntimeException {
    public InvalidEventException(String message) {
        super(message);
    }
}
