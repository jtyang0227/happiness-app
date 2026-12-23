package kr.happiness.discovery.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import kr.happiness.discovery.IntegrationTest;
import kr.happiness.discovery.config.DiscoveryProperties;
import kr.happiness.discovery.search.Photographer;
import kr.happiness.discovery.search.PhotographerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

/** 같은 키 폴더로 k1 서버 → k2 서버를 차례로 띄운 것과 같은 상황을 실제 PostgreSQL에서 돌린다. */
@AutoConfigureMockMvc
class KeyRotationIntegrationTest extends IntegrationTest {
    @TempDir Path dir;
    @Autowired JdbcClient jdbc;
    @Autowired TransactionTemplate tx;
    @Autowired PhotographerRepository photographers;
    @Autowired MockMvc mvc;

    @BeforeEach
    void clean() {
        // 다른 시험의 예약은 다른(메모리) 키로 잠겨 있어 섞이면 셀 수 없다
        jdbc.sql("TRUNCATE bookings CASCADE").update();
    }

    /** 서버 한 대: 키 폴더를 읽어 만든 암호기와 교체 작업. */
    record Server(KeyRing keys, FieldCipher cipher, KeyRotationService rotation) {}

    Server server(Path keyDir, String kid) {
        KeyRing keys = new KeyRing(new DiscoveryProperties(null, null, null, null,
                new DiscoveryProperties.Crypto(keyDir.toString(), kid, "s1", "m1"), null, null));
        FieldCipher cipher = new FieldCipher(keys);
        return new Server(keys, cipher, new KeyRotationService(jdbc, tx, cipher, keys));
    }

    void insert(Server s, int from, int count) {
        long photographer = photographers.save(new Photographer(java.util.concurrent.ThreadLocalRandom.current().nextLong(1_000_000, 9_000_000_000L), "작가", "서울", "소개", "웨딩", 300_000)).getId();
        for (int i = from; i < from + count; i++) {
            jdbc.sql("""
                    INSERT INTO bookings (photographer_id, member_id, slot_start, slot_end, occupied_until, status, amount, client_name, client_contact)
                    VALUES (?, 1, now(), now() + interval '1 hour', now() + interval '1 hour', 'CANCELLED', 0, ?, ?)
                    """).params(photographer, s.cipher().encrypt("손님" + i, EncryptedClientField.AAD),
                    s.cipher().encrypt("010-0000-" + i, EncryptedClientField.AAD)).update();
        }
    }

    List<String> names(Server s) {
        return jdbc.sql("SELECT client_name FROM bookings ORDER BY id").query(String.class).list().stream()
                .map(v -> s.cipher().decrypt(v, EncryptedClientField.AAD)).toList();
    }

    @Test
    void old_rows_move_to_the_new_key_and_old_key_becomes_removable() throws Exception {
        Server k1 = server(dir, "k1");
        int n = KeyRotationService.BATCH * 2 + 1; // 묶음 경계를 넘긴다
        insert(k1, 0, n);
        List<String> before = names(k1);
        var untouched = jdbc.sql("SELECT id, version, updated_at FROM bookings ORDER BY id").query().listOfRows();

        Server k2 = server(dir, "k2");
        assertThat(k2.keys().kids()).containsExactlyInAnyOrder("k1", "k2");
        assertThat(names(k2)).isEqualTo(before); // 바꾸기 전에도 옛 키로 읽힌다
        assertThat(k2.rotation().status().valuesByKid()).containsOnly(java.util.Map.entry("k1", 2L * n));
        assertThat(k2.rotation().status().removable()).isEmpty();

        assertThat(k2.rotation().rotateAll()).isEqualTo(new KeyRotationService.Result(n, 0));

        assertThat(names(k2)).isEqualTo(before);
        assertThat(jdbc.sql("SELECT id, version, updated_at FROM bookings ORDER BY id").query().listOfRows()).isEqualTo(untouched);
        assertThat(k2.rotation().status()).isEqualTo(
                new KeyRotationService.Status("k2", java.util.Map.of("k2", 2L * n), List.of("k1"), List.of()));
        assertThat(k2.rotation().rotateAll()).isEqualTo(new KeyRotationService.Result(0, 0)); // 다시 돌려도 할 일 없음

        java.nio.file.Files.delete(dir.resolve("k1.dek")); // 옛 키를 치운 뒤 다시 켜도 읽힌다
        assertThat(names(server(dir, "k2"))).isEqualTo(before);
    }

    @Test
    void unreadable_row_is_left_alone_and_does_not_stop_the_others(@TempDir Path otherDir) {
        Server k1 = server(dir, "k1");
        insert(server(otherDir, "lost"), 0, 1); // 키 파일을 잃어버린 값
        insert(k1, 1, 3);
        String lost = jdbc.sql("SELECT client_name FROM bookings ORDER BY id LIMIT 1").query(String.class).single();

        Server k2 = server(dir, "k2");
        assertThat(k2.rotation().rotateAll()).isEqualTo(new KeyRotationService.Result(3, 1));
        assertThat(jdbc.sql("SELECT client_name FROM bookings ORDER BY id LIMIT 1").query(String.class).single()).isEqualTo(lost);
        assertThat(k2.rotation().status().missing()).containsExactly("lost");
    }

    @Test
    void two_servers_rotate_together_without_losing_or_repeating_rows() throws Exception {
        Server k1 = server(dir, "k1");
        insert(k1, 0, KeyRotationService.BATCH * 3);
        List<String> before = names(k1);
        Server a = server(dir, "k2");
        Server b = server(dir, "k2");
        int total = 0;
        try (var pool = Executors.newFixedThreadPool(2)) {
            for (var f : pool.invokeAll(List.<Callable<KeyRotationService.Result>>of(a.rotation()::rotateAll, b.rotation()::rotateAll))) {
                assertThat(f.get().failed()).isZero();
                total += f.get().rotated();
            }
        }
        assertThat(total).isEqualTo(before.size());
        assertThat(names(a)).isEqualTo(before);
        assertThat(a.rotation().status().valuesByKid()).containsOnlyKeys("k2");
    }

    @Test
    void signing_status_counts_receipts_by_key_and_reports_missing_public_keys() {
        Server k1 = server(dir, "k1");
        insert(k1, 0, 3);
        List<Long> ids = jdbc.sql("SELECT id FROM bookings ORDER BY id").query(Long.class).list();
        String[] signatures = {"abc", "v1.s1.abc", "v1.s9.abc"}; // 첫 값은 키 id가 없던 때의 서명
        for (int i = 0; i < 3; i++) {
            jdbc.sql("INSERT INTO payments (booking_id, amount, status, receipt, receipt_signature) VALUES (?, 0, 'COMPLETED', '{}', ?)")
                    .params(ids.get(i), signatures[i]).update();
        }
        assertThat(k1.rotation().signingStatus()).isEqualTo(new KeyRotationService.SigningStatus("s1",
                java.util.Map.of("s1", 2L, "s9", 1L), List.of(), List.of("s9")));
    }

    @Test
    void status_is_admin_only_and_carries_no_key_material() throws Exception {
        mvc.perform(get("/api/admin/crypto/keys")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/crypto/keys").header("Authorization", token(5))).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/crypto/keys").header("Authorization", token(1, "ADMIN"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.active").value("k1")).andExpect(jsonPath("$.data.length()").value(4))
                .andExpect(jsonPath("$.signing.active").value("s1")).andExpect(jsonPath("$.signing.length()").value(4))
                .andExpect(jsonPath("$.kem.active").value("m1")).andExpect(jsonPath("$.kem.length()").value(2))
                .andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void key_id_that_would_break_the_stored_format_is_rejected() {
        assertThatThrownBy(() -> server(dir, "k.2")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> server(dir, "../k2")).isInstanceOf(IllegalStateException.class);
    }
}
