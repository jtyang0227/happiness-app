package com.happiness.app.photo.pipeline;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

/** photo-uploaded 이벤트 발행. 브로커가 받았다는 확인(ack)까지 기다려, 실패하면 예외를 던진다(호출 쪽이 동기 처리로 되돌림). */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
public class PhotoEventPublisher {

    private static final long SEND_TIMEOUT_MS = 3000;

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper;

    public void publish(PhotoUploadedEvent event) throws Exception {
        String payload;
        try {
            payload = objectMapper.writeValueAsString(event);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("이벤트 직렬화 실패", e);
        }
        kafkaTemplate.send(KafkaPipelineConfig.TOPIC, String.valueOf(event.photoId()), payload)
                .get(SEND_TIMEOUT_MS, TimeUnit.MILLISECONDS);
    }
}
