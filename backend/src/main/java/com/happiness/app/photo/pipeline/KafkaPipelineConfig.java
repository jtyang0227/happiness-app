package com.happiness.app.photo.pipeline;

import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.common.TopicPartition;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.FixedBackOff;

/**
 * 사진 후처리 파이프라인 설정. app.kafka.enabled=true 일 때만 켜진다(기본 꺼짐 → 기존 동기 처리).
 * 실패한 메시지는 1초 간격 2번 재시도 후 photo-uploaded.DLT 로 보낸다.
 */
@Configuration
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
public class KafkaPipelineConfig {

    public static final String TOPIC = "photo-uploaded";
    public static final String DLT = TOPIC + ".DLT";

    @Bean
    public NewTopic photoUploadedTopic() {
        return TopicBuilder.name(TOPIC).partitions(3).replicas(1).build();
    }

    @Bean
    public NewTopic photoUploadedDlt() {
        return TopicBuilder.name(DLT).partitions(1).replicas(1).build();
    }

    @Bean
    public DefaultErrorHandler kafkaErrorHandler(KafkaTemplate<String, String> template) {
        // spring-kafka 3.x 기본 DLT 이름은 "<topic>-dlt" 라서 위에서 만든 DLT 토픽으로 명시 지정한다(파티션 -1 = 프로듀서가 결정).
        var recoverer = new DeadLetterPublishingRecoverer(template, (record, ex) -> new TopicPartition(DLT, -1));
        return new DefaultErrorHandler(recoverer, new FixedBackOff(1000L, 2));
    }
}
