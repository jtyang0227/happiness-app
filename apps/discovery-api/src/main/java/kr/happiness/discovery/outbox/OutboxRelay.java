package kr.happiness.discovery.outbox;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 아웃박스 → Kafka. 키 = 예약 id라 한 예약의 이벤트는 같은 파티션에 순서대로 들어간다.
 * 발행 후 기록 전에 죽으면 다시 보낼 수 있다(최소 한 번) → 소비자가 event-id로 중복을 거른다.
 */
@Component
public class OutboxRelay {
    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);
    private final OutboxRepository repo;
    private final KafkaTemplate<String, String> kafka;

    public OutboxRelay(OutboxRepository repo, KafkaTemplate<String, String> kafka) {
        this.repo = repo;
        this.kafka = kafka;
    }

    @Scheduled(fixedDelayString = "${discovery.outbox.poll-ms:300}")
    @Transactional
    public int relay() {
        List<OutboxEvent> batch = repo.lockUnsent(100);
        int sent = 0;
        for (OutboxEvent e : batch) {
            var record = new ProducerRecord<String, String>(e.getTopic(), String.valueOf(e.getAggregateId()), e.getPayload());
            record.headers().add(Topics.HEADER_EVENT_ID, e.getId().toString().getBytes(StandardCharsets.UTF_8));
            record.headers().add(Topics.HEADER_EVENT_TYPE, e.getEventType().getBytes(StandardCharsets.UTF_8));
            if (e.getSignature() != null) record.headers().add(Topics.HEADER_SIGNATURE, e.getSignature().getBytes(StandardCharsets.UTF_8));
            try {
                kafka.send(record).get(10, TimeUnit.SECONDS);
                e.markSent(Instant.now());
                sent++;
            } catch (Exception ex) {
                if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
                e.failedAttempt();
                log.warn("outbox publish failed id={} topic={} cause={}", e.getId(), e.getTopic(), ex.getClass().getSimpleName());
                break; // 순서를 지키기 위해 이번 주기는 여기서 멈춘다
            }
        }
        return sent;
    }
}
