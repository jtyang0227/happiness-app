package kr.happiness.discovery.outbox;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.ExponentialBackOff;

@Configuration
public class KafkaConfig {

    @Bean
    KafkaAdmin.NewTopics topics() {
        String[] names = {Topics.BOOKING_REQUESTED, Topics.BOOKING_CONFIRMED, Topics.BOOKING_CANCELLED, Topics.BOOKING_EXPIRED,
                Topics.BOOKING_RESCHEDULED, Topics.BOOKING_HELD, Topics.PAYMENT_COMPLETED, Topics.PAYMENT_FAILED, Topics.PAYMENT_REFUNDED};
        NewTopic[] all = new NewTopic[names.length * 2];
        for (int i = 0; i < names.length; i++) {
            all[i * 2] = TopicBuilder.name(names[i]).partitions(3).replicas(1).build();
            all[i * 2 + 1] = TopicBuilder.name(names[i] + "-dlt").partitions(3).replicas(1).build();
        }
        return new KafkaAdmin.NewTopics(all);
    }

    /** 처리 실패: 0.5초 → 1초 간격으로 두 번 더 시도(총 3번), 그래도 안 되면 <topic>-dlt. 서명 오류는 재시도 없이 바로 DLT. */
    @Bean
    DefaultErrorHandler kafkaErrorHandler(KafkaTemplate<String, String> template) {
        var recoverer = new DeadLetterPublishingRecoverer(template,
                (record, ex) -> new org.apache.kafka.common.TopicPartition(record.topic() + "-dlt", record.partition()));
        var backOff = new ExponentialBackOff(500, 2.0);
        backOff.setMaxAttempts(2);
        var handler = new DefaultErrorHandler(recoverer, backOff);
        handler.addNotRetryableExceptions(InvalidEventException.class);
        return handler;
    }
}
