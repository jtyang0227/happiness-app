package kr.happiness.discovery.ai;

/** 외부 모델을 못 쓸 때. 호출한 쪽은 대체 결과로 내려간다. 메시지에 프롬프트·키를 넣지 않는다. */
public class AiUnavailableException extends RuntimeException {
    public AiUnavailableException(String message) {
        super(message);
    }
}
