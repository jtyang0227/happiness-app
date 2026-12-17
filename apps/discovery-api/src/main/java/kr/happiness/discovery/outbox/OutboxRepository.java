package kr.happiness.discovery.outbox;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface OutboxRepository extends JpaRepository<OutboxEvent, UUID> {
    /** 여러 릴레이(서버 여러 대)가 같은 행을 동시에 보내지 않게 SKIP LOCKED. */
    @Query(value = """
            SELECT * FROM outbox_events WHERE sent_at IS NULL
            ORDER BY created_at LIMIT :limit FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    List<OutboxEvent> lockUnsent(int limit);

    long countBySentAtIsNull();

    List<OutboxEvent> findByAggregateIdOrderByCreatedAt(Long aggregateId);
}
