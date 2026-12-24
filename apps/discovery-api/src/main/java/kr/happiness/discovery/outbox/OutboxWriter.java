package kr.happiness.discovery.outbox;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** 상태 변경과 같은 트랜잭션에서 이벤트를 기록한다(MANDATORY: 트랜잭션 밖에서 부르면 실패해 실수를 바로 드러낸다). */
@Component
public class OutboxWriter {
    private final OutboxRepository repo;
    private final JsonMapper json;
    private final EventSigner signer;

    public OutboxWriter(OutboxRepository repo, JsonMapper json, EventSigner signer) {
        this.repo = repo;
        this.json = json;
        this.signer = signer;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public UUID write(String topic, long bookingId, Map<String, Object> data) {
        UUID id = UUID.randomUUID();
        String payload = json.writeValueAsString(new EventEnvelope(id, topic, Instant.now(), bookingId, data));
        repo.save(new OutboxEvent(id, bookingId, topic, topic, payload, signer.sign(payload)));
        return id;
    }
}
