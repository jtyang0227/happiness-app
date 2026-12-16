package kr.happiness.discovery.outbox;

import java.nio.charset.StandardCharsets;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.header.Header;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** 소비자 공통: 서명 확인 → 본문 읽기. 서명이 틀리면 처리하지 않는다. */
@Component
public class EventReader {
    private final JsonMapper json;
    private final EventSigner signer;

    public EventReader(JsonMapper json, EventSigner signer) {
        this.json = json;
        this.signer = signer;
    }

    public EventEnvelope read(ConsumerRecord<String, String> record) {
        Header sig = record.headers().lastHeader(Topics.HEADER_SIGNATURE);
        String signature = sig == null ? null : new String(sig.value(), StandardCharsets.UTF_8);
        if (!signer.verify(record.value(), signature)) {
            throw new InvalidEventException("signature mismatch topic=" + record.topic() + " offset=" + record.offset());
        }
        try {
            return json.readValue(record.value(), EventEnvelope.class);
        } catch (Exception e) {
            throw new InvalidEventException("unreadable event topic=" + record.topic());
        }
    }
}
