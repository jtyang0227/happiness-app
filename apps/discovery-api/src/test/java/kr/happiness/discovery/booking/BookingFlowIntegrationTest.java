package kr.happiness.discovery.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import kr.happiness.discovery.IntegrationTest;
import kr.happiness.discovery.crypto.MlDsaSigner;
import kr.happiness.discovery.outbox.Topics;
import kr.happiness.discovery.search.Photographer;
import kr.happiness.discovery.search.PhotographerRepository;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 2·3·4단계 통합 시험: 실제 PostgreSQL + Kafka. 비동기 단계는 상태가 바뀔 때까지 기다린다(최대 20초). */
@AutoConfigureMockMvc
class BookingFlowIntegrationTest extends IntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JsonMapper json;
    @Autowired JdbcClient jdbc;
    @Autowired PhotographerRepository photographers;
    @Autowired BookingService bookingService;
    @Autowired MlDsaSigner signer;
    @Autowired KafkaTemplate<String, String> kafka;
    @Value("${spring.kafka.bootstrap-servers}") String bootstrap;

    static long newMember() {
        return ThreadLocalRandom.current().nextLong(1_000_000, 9_000_000_000L);
    }

    long newPhotographer(long ownerMemberId) {
        return photographers.save(new Photographer(ownerMemberId, "작가" + ownerMemberId, "서울", "소개", "웨딩", 300_000)).getId();
    }

    List<String> freeSlots(long photographerId, int minDaysAhead) throws Exception {
        LocalDate from = LocalDate.now().plusDays(minDaysAhead);
        String body = mvc.perform(get("/api/photographers/{id}/slots", photographerId)
                        .param("from", from.toString()).param("to", from.plusDays(20).toString()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        List<String> out = new java.util.ArrayList<>();
        for (JsonNode n : json.readTree(body)) if (n.get("available").asBoolean()) out.add(n.get("start").asString());
        return out;
    }

    JsonNode request(long member, long photographerId, String slot, int expectStatus) throws Exception {
        String body = json.writeValueAsString(Map.of("photographerId", photographerId, "slotStart", slot,
                "clientName", "홍길동", "clientContact", "010-1234-5678"));
        String res = mvc.perform(post("/api/bookings").header("Authorization", token(member))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is(expectStatus)).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return json.readTree(res);
    }

    JsonNode booking(long member, long id) throws Exception {
        return json.readTree(mvc.perform(get("/api/bookings/{id}", id).header("Authorization", token(member)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    static <T> T await(Supplier<T> s, java.util.function.Predicate<T> ok) throws InterruptedException {
        T v = null;
        for (int i = 0; i < 100; i++) {
            v = s.get();
            if (ok.test(v)) return v;
            Thread.sleep(200);
        }
        throw new AssertionError("timed out, last=" + v);
    }

    JsonNode awaitStatus(long member, long id, String status) throws InterruptedException {
        return await(() -> {
            try { return booking(member, id); } catch (Exception e) { throw new RuntimeException(e); }
        }, n -> status.equals(n.get("status").asString()));
    }

    JsonNode confirm(long member, long paymentId, String key, int expect) throws Exception {
        return json.readTree(mvc.perform(post("/api/payments/{id}/confirm", paymentId).header("Authorization", token(member))
                        .header("Idempotency-Key", key))
                .andExpect(status().is(expect)).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    /** 확정까지 데려간 예약 id. */
    long confirmedBooking(long member, long photographerId, String slot) throws Exception {
        long id = request(member, photographerId, slot, 201).get("id").asLong();
        long paymentId = awaitStatus(member, id, "PAYMENT_PENDING").get("payment").get("id").asLong();
        confirm(member, paymentId, UUID.randomUUID().toString(), 200);
        awaitStatus(member, id, "CONFIRMED");
        return id;
    }

    @Test
    void request_pay_confirm_notify_end_to_end() throws Exception {
        long owner = newMember(), client = newMember();
        long pid = newPhotographer(owner);
        String slot = freeSlots(pid, 10).getFirst();

        JsonNode created = request(client, pid, slot, 201);
        assertThat(created.get("status").asString()).isEqualTo("REQUESTED");
        assertThat(created.get("clientContactMasked").asString()).isEqualTo("010-****-5678");
        long id = created.get("id").asLong();

        JsonNode pending = awaitStatus(client, id, "PAYMENT_PENDING");
        long paymentId = pending.get("payment").get("id").asLong();
        assertThat(pending.get("paymentDueAt").isNull()).isFalse();

        JsonNode paid = confirm(client, paymentId, "key-" + id, 200);
        assertThat(paid.get("status").asString()).isEqualTo("COMPLETED");
        // 영수증은 ML-DSA-65로 서명 — 한 글자만 바꿔도 검증 실패
        String receipt = paid.get("receipt").asString(), sig = paid.get("receiptSignature").asString();
        assertThat(signer.verify(receipt, sig)).isTrue();
        assertThat(signer.verify(receipt.replace("300000", "3000"), sig)).isFalse();

        // 같은 키로 다시 보내도 같은 결과(이중 결제 없음), 다른 키는 409
        assertThat(confirm(client, paymentId, "key-" + id, 200).get("paymentId").asLong()).isEqualTo(paymentId);
        confirm(client, paymentId, "other-" + id, 409);

        awaitStatus(client, id, "CONFIRMED");
        await(() -> jdbc.sql("SELECT count(*) FROM notifications WHERE booking_id = ? AND type = 'BOOKING_CONFIRMED'")
                .param(id).query(Integer.class).single(), n -> n == 2); // 예약자 + 작가
        mvc.perform(get("/api/notifications").header("Authorization", token(owner)))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].type").value("BOOKING_CONFIRMED"));
    }

    @Test
    void other_member_cannot_see_or_pay_someone_elses_booking() throws Exception {
        long client = newMember(), stranger = newMember();
        long pid = newPhotographer(newMember());
        long id = request(client, pid, freeSlots(pid, 10).getFirst(), 201).get("id").asLong();
        long paymentId = awaitStatus(client, id, "PAYMENT_PENDING").get("payment").get("id").asLong();
        mvc.perform(get("/api/bookings/{id}", id).header("Authorization", token(stranger))).andExpect(status().isNotFound());
        confirm(stranger, paymentId, "x-" + id, 404);
        mvc.perform(post("/api/bookings/{id}/cancel", id).header("Authorization", token(stranger))).andExpect(status().isNotFound());
        mvc.perform(get("/api/bookings/{id}", id)).andExpect(status().isUnauthorized());
    }

    @Test
    void hundred_concurrent_requests_for_one_slot_only_one_wins() throws Exception {
        long pid = newPhotographer(newMember());
        Instant slot = Instant.parse(freeSlots(pid, 10).getFirst());
        AtomicInteger ok = new AtomicInteger(), conflict = new AtomicInteger(), other = new AtomicInteger();
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Callable<Void>> tasks = new java.util.ArrayList<>();
            for (int i = 0; i < 100; i++) {
                long m = newMember();
                tasks.add(() -> {
                    try {
                        bookingService.request(m, pid, slot, "동시", "010-0000-0000");
                        ok.incrementAndGet();
                    } catch (org.springframework.dao.DataIntegrityViolationException e) {
                        conflict.incrementAndGet();
                    } catch (RuntimeException e) {
                        other.incrementAndGet();
                    }
                    return null;
                });
            }
            pool.invokeAll(tasks);
        }
        assertThat(ok.get()).isEqualTo(1);
        assertThat(conflict.get()).isEqualTo(99);
        assertThat(other.get()).isZero();
    }

    @Test
    void client_name_and_contact_are_stored_only_as_ciphertext() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        long id = request(client, pid, freeSlots(pid, 10).getFirst(), 201).get("id").asLong();
        Map<String, Object> row = jdbc.sql("SELECT client_name, client_contact FROM bookings WHERE id = ?").param(id).query().singleRow();
        assertThat((String) row.get("client_name")).startsWith("v1.").doesNotContain("홍길동");
        assertThat((String) row.get("client_contact")).startsWith("v1.").doesNotContain("1234");
        assertThat(booking(client, id).get("clientName").asString()).isEqualTo("홍길동");
    }

    @Test
    void forged_event_goes_to_dlt_and_changes_nothing() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        long id = request(client, pid, freeSlots(pid, 10).getFirst(), 201).get("id").asLong();
        awaitStatus(client, id, "PAYMENT_PENDING");
        // 결제 완료를 흉내 낸 가짜 이벤트(서명 없음/틀림) → 재시도 없이 DLT, 예약은 그대로
        String payload = json.writeValueAsString(Map.of("eventId", UUID.randomUUID().toString(), "type", Topics.PAYMENT_COMPLETED,
                "occurredAt", Instant.now().toString(), "bookingId", id, "data", Map.of()));
        var record = new ProducerRecord<String, String>(Topics.PAYMENT_COMPLETED, String.valueOf(id), payload);
        record.headers().add(Topics.HEADER_SIGNATURE, signer.sign(payload + " ").getBytes(StandardCharsets.UTF_8));
        kafka.send(record).get();

        Properties p = new Properties();
        p.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrap);
        p.put(ConsumerConfig.GROUP_ID_CONFIG, "dlt-check-" + UUID.randomUUID());
        p.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        try (var consumer = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer())) {
            consumer.subscribe(List.of(Topics.PAYMENT_COMPLETED + "-dlt"));
            boolean found = false;
            long until = System.currentTimeMillis() + 20_000;
            while (!found && System.currentTimeMillis() < until) {
                for (var r : consumer.poll(Duration.ofMillis(500))) if (r.value().equals(payload)) found = true;
            }
            assertThat(found).isTrue();
        }
        assertThat(booking(client, id).get("status").asString()).isEqualTo("PAYMENT_PENDING");
    }

    @Test
    void duplicate_delivery_is_processed_once() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        long id = confirmedBooking(client, pid, freeSlots(pid, 10).getFirst());
        await(() -> jdbc.sql("SELECT count(*) FROM notifications WHERE booking_id = ?").param(id).query(Integer.class).single(), n -> n == 2);
        // 같은 이벤트(같은 id·서명)를 Kafka에 한 번 더 → 알림이 늘지 않는다
        Map<String, Object> e = jdbc.sql("SELECT id, payload, signature FROM outbox_events WHERE aggregate_id = ? AND event_type = ?")
                .param(id).param(Topics.BOOKING_CONFIRMED).query().singleRow();
        var record = new ProducerRecord<String, String>(Topics.BOOKING_CONFIRMED, String.valueOf(id), (String) e.get("payload"));
        record.headers().add(Topics.HEADER_EVENT_ID, e.get("id").toString().getBytes(StandardCharsets.UTF_8));
        record.headers().add(Topics.HEADER_SIGNATURE, ((String) e.get("signature")).getBytes(StandardCharsets.UTF_8));
        kafka.send(record).get();
        Thread.sleep(3000);
        assertThat(jdbc.sql("SELECT count(*) FROM notifications WHERE booking_id = ?").param(id).query(Integer.class).single()).isEqualTo(2);
    }

    @Test
    void unpaid_booking_expires_and_releases_the_slot() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        String slot = freeSlots(pid, 10).getFirst();
        long id = request(client, pid, slot, 201).get("id").asLong();
        awaitStatus(client, id, "PAYMENT_PENDING");
        request(newMember(), pid, slot, 409); // 잡혀 있는 동안은 다른 사람이 못 잡는다
        jdbc.sql("UPDATE bookings SET payment_due_at = now() - interval '1 minute' WHERE id = ?").param(id).update();
        assertThat(bookingService.expirePaymentHolds()).isGreaterThanOrEqualTo(1);
        JsonNode expired = booking(client, id);
        assertThat(expired.get("status").asString()).isEqualTo("EXPIRED");
        assertThat(expired.get("payment").get("status").asString()).isEqualTo("CANCELLED");
        request(newMember(), pid, slot, 201); // 슬롯이 풀렸다
    }

    @Test
    void cancel_a_week_ahead_refunds_in_full() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        long id = confirmedBooking(client, pid, freeSlots(pid, 10).getFirst());
        JsonNode cancelled = json.readTree(mvc.perform(post("/api/bookings/{id}/cancel", id).header("Authorization", token(client)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(cancelled.get("status").asString()).isEqualTo("CANCELLED");
        assertThat(cancelled.get("refundRate").asInt()).isEqualTo(100);
        assertThat(cancelled.get("payment").get("status").asString()).isEqualTo("REFUNDED");
        assertThat(cancelled.get("payment").get("refundAmount").asInt()).isEqualTo(300_000);
    }

    @Test
    void reschedule_moves_to_free_slot_and_rejects_taken_one() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        List<String> slots = freeSlots(pid, 10);
        long id = confirmedBooking(client, pid, slots.get(0));
        long other = request(newMember(), pid, slots.get(1), 201).get("id").asLong();
        assertThat(other).isPositive();
        mvc.perform(post("/api/bookings/{id}/reschedule", id).header("Authorization", token(client))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"slotStart\":\"" + slots.get(1) + "\"}"))
                .andExpect(status().isConflict());
        mvc.perform(post("/api/bookings/{id}/reschedule", id).header("Authorization", token(client))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"slotStart\":\"" + slots.get(2) + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.slotStart").value(slots.get(2)));
        request(newMember(), pid, slots.get(0), 201); // 원래 칸은 풀렸다
    }

    @Test
    void burst_requester_is_held_for_admin_review() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        // 최근 한 시간에 15번 잡았다 놓은 기록(취소 상태라 슬롯은 차지하지 않음)
        for (int i = 0; i < 15; i++) {
            jdbc.sql("""
                    INSERT INTO bookings (photographer_id, member_id, slot_start, slot_end, occupied_until, status, amount, client_name, client_contact)
                    VALUES (?, ?, now() + interval '30 day', now() + interval '30 day 2 hour', now() + interval '30 day 3 hour', 'CANCELLED', 1, 'x', 'x')
                    """).param(pid).param(client).update();
        }
        JsonNode held = request(client, pid, freeSlots(pid, 10).getFirst(), 201);
        assertThat(held.get("status").asString()).isEqualTo("HELD_FOR_REVIEW");
        long id = held.get("id").asLong();
        mvc.perform(post("/api/admin/bookings/{id}/review", id).header("Authorization", token(client))
                .contentType(MediaType.APPLICATION_JSON).content("{\"approve\":true}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/bookings/{id}/review", id).header("Authorization", token(1, "WM"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approve\":true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REQUESTED"));
        awaitStatus(client, id, "PAYMENT_PENDING");
    }

    @Test
    void ordinary_first_booking_is_not_held() throws Exception {
        long pid = newPhotographer(newMember());
        assertThat(request(newMember(), pid, freeSlots(pid, 10).getFirst(), 201).get("status").asString()).isEqualTo("REQUESTED");
    }

    @Test
    void public_keys_endpoint_exposes_only_public_keys() throws Exception {
        mvc.perform(get("/api/security/keys")).andExpect(status().isOk())
                .andExpect(jsonPath("$.signature.alg").value("ML-DSA-65"))
                .andExpect(jsonPath("$.signature.verifyKeys.s1").isString())
                .andExpect(jsonPath("$.kem.alg").value("X25519+ML-KEM-768 (HKDF-SHA256)"));
    }

    @Test
    void only_owner_can_change_availability() throws Exception {
        long owner = newMember();
        long pid = newPhotographer(owner);
        String body = "{\"weekdays\":[6,7],\"timeSlots\":[\"09:00\"],\"slotMinutes\":60,\"bufferMinutes\":0,\"minLeadHours\":24}";
        mvc.perform(put("/api/photographers/{id}/availability", pid)
                .header("Authorization", token(newMember())).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
        mvc.perform(put("/api/photographers/{id}/availability", pid)
                .header("Authorization", token(owner)).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk());
        List<String> slots = freeSlots(pid, 3);
        assertThat(slots).isNotEmpty().allMatch(s -> s.endsWith("T00:00:00Z")); // 09:00 KST
    }

    @Test
    void rescheduling_far_away_does_not_raise_the_refund_rate() throws Exception {
        long client = newMember();
        long pid = newPhotographer(newMember());
        long id = confirmedBooking(client, pid, freeSlots(pid, 10).getFirst());
        // 촬영 5일 전으로 만든다(이때 취소하면 50%)
        jdbc.sql("""
                UPDATE bookings SET slot_start = now() + interval '5 day', slot_end = now() + interval '5 day 2 hour',
                       occupied_until = now() + interval '5 day 150 minute' WHERE id = ?
                """).param(id).update();
        mvc.perform(post("/api/bookings/{id}/reschedule", id).header("Authorization", token(client))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"slotStart\":\"" + freeSlots(pid, 30).getFirst() + "\"}"))
                .andExpect(status().isOk());
        mvc.perform(post("/api/bookings/{id}/cancel", id).header("Authorization", token(client)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.refundRate").value(50))
                .andExpect(jsonPath("$.payment.refundAmount").value(150_000));
    }

    @Test
    void bad_requests_stay_4xx_and_never_become_500() throws Exception {
        String auth = token(newMember());
        mvc.perform(get("/api/search")).andExpect(status().isBadRequest()); // q 없음
        mvc.perform(get("/api/search").param("q", "웨딩\0스냅")).andExpect(status().isOk()); // NUL 문자
        mvc.perform(get("/api/no-such-path").header("Authorization", auth)).andExpect(status().isNotFound());
        mvc.perform(put("/api/bookings").header("Authorization", auth)).andExpect(status().isMethodNotAllowed());
        mvc.perform(post("/api/bookings").header("Authorization", auth).contentType(MediaType.TEXT_PLAIN).content("x"))
                .andExpect(status().isUnsupportedMediaType());
        mvc.perform(post("/api/bookings").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON).content("{깨진"))
                .andExpect(status().isBadRequest());

        long owner = newMember();
        long pid = newPhotographer(owner);
        mvc.perform(get("/api/photographers/{id}/slots", pid).param("from", "+999999999-12-31").param("to", "+999999999-12-31"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/photographers/{id}/availability", pid).header("Authorization", token(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"weekdays\":[null],\"timeSlots\":[\"09:00\"],\"slotMinutes\":60,\"bufferMinutes\":0,\"minLeadHours\":24}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void refresh_token_is_not_accepted_as_login() throws Exception {
        mvc.perform(get("/api/bookings").header("Authorization", token(newMember(), "US", "REFRESH"))).andExpect(status().isUnauthorized());
    }
}
