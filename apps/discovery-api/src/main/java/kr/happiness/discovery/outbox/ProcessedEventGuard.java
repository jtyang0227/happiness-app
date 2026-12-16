package kr.happiness.discovery.outbox;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 멱등 소비자: (event_id, consumer)를 처리와 같은 트랜잭션에 기록. 이미 있으면 처리하지 않는다. */
@Component
public class ProcessedEventGuard {
    private final JdbcClient jdbc;

    public ProcessedEventGuard(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 처음이면 true(처리하라), 이미 처리했으면 false. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean firstTime(UUID eventId, String consumer) {
        return jdbc.sql("INSERT INTO processed_events (event_id, consumer) VALUES (:id, :c) ON CONFLICT DO NOTHING")
                .param("id", eventId).param("c", consumer).update() == 1;
    }
}
