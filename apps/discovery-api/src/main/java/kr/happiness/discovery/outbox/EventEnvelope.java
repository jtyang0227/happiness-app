package kr.happiness.discovery.outbox;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/** Kafka 메시지 본문. data에 연락처 같은 개인정보를 넣지 않는다(id·상태·금액만). */
public record EventEnvelope(UUID eventId, String type, Instant occurredAt, long bookingId, Map<String, Object> data) {}
