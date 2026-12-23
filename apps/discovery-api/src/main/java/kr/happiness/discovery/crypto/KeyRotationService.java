package kr.happiness.discovery.crypto;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 데이터 키 교체: active-kid를 새 값으로 바꾸고 다시 켜면, 옛 키로 잠긴 예약자 이름·연락처를 새 키로 다시 잠근다.
 * 묶음(200행)마다 따로 커밋하고 "옛 키인 행"만 고르므로, 중간에 꺼져도 다음 실행이 남은 행부터 이어 간다.
 * 예약의 version·updated_at은 그대로 둔다 — 내용은 같고, 사용자의 동시 수정을 409로 막을 이유가 없다.
 * 같은 순간 예약이 바뀌어도 JPA는 두 칸을 지금 쓰는 키로 새로 잠가 저장하므로 옛 값으로 되돌아가지 않는다.
 */
@Service
public class KeyRotationService {
    private static final Logger log = LoggerFactory.getLogger(KeyRotationService.class);
    static final int BATCH = 200;

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final FieldCipher cipher;
    private final KeyRing keys;

    public KeyRotationService(JdbcClient jdbc, TransactionTemplate tx, FieldCipher cipher, KeyRing keys) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.cipher = cipher;
        this.keys = keys;
    }

    /** failed: 풀리지 않아 건드리지 않은 행(키 파일이 없거나 값이 깨짐). */
    public record Result(int rotated, int failed) {}

    /** removable: 아무 값도 잠그고 있지 않아 치워도 되는 옛 키. missing: 값은 남아 있는데 키 파일이 없는 id. */
    public record Status(String active, Map<String, Long> valuesByKid, List<String> removable, List<String> missing) {}

    /**
     * 서명 키. receiptsByKid: 영수증을 서명한 키별 수(이 키들의 .pub은 남겨 둬야 한다).
     * removablePrivate: 더는 서명하지 않아 .key를 치워도 되는 id. missing: 영수증은 있는데 .pub이 없어 검증 못 하는 id.
     */
    public record SigningStatus(String active, Map<String, Long> receiptsByKid, List<String> removablePrivate, List<String> missing) {}

    private record Row(long id, String name, String contact) {}

    /**
     * 켜진 직후 한 번, 그 뒤 한 시간마다(그사이 옛 설정의 서버가 옛 키로 쓴 행을 마저 바꾼다).
     * fixedDelay 작업들은 스레드 하나를 나눠 쓰므로(가상 스레드 스케줄러) fixedRate로 둔다 — 행이 많아도 아웃박스 발송이 밀리지 않는다.
     */
    @Scheduled(initialDelayString = "${discovery.crypto.rotate-initial-delay-ms:10000}",
            fixedRateString = "${discovery.crypto.rotate-interval-ms:3600000}")
    void scheduled() {
        Result r = rotateAll();
        if (r.rotated() > 0) log.info("crypto: re-encrypted {} bookings to kid={}", r.rotated(), keys.activeKid());
        if (r.failed() > 0) log.error("crypto: {} bookings could not be decrypted, left as is (missing key file or damaged value)", r.failed());
    }

    public Result rotateAll() {
        int rotated = 0;
        int failed = 0;
        long after = 0;
        while (true) {
            long from = after;
            List<Long> bad = new ArrayList<>();
            List<Row> rows = tx.execute(status -> rotateBatch(from, bad));
            if (rows.isEmpty()) return new Result(rotated, failed);
            rotated += rows.size() - bad.size();
            failed += bad.size();
            after = rows.getLast().id();
        }
    }

    private List<Row> rotateBatch(long after, List<Long> bad) {
        // 여러 서버가 함께 돌아도 같은 행을 두 번 잡지 않는다. 건너뛴 행은 잡은 쪽이 끝내거나 다음 실행이 처리한다.
        List<Row> rows = jdbc.sql("""
                SELECT id, client_name, client_contact FROM bookings
                WHERE id > :after AND (split_part(client_name, '.', 2) <> :kid OR split_part(client_contact, '.', 2) <> :kid)
                ORDER BY id LIMIT :limit FOR UPDATE SKIP LOCKED
                """).param("after", after).param("kid", keys.activeKid()).param("limit", BATCH)
                .query((rs, n) -> new Row(rs.getLong(1), rs.getString(2), rs.getString(3))).list();
        for (Row r : rows) {
            String name;
            String contact;
            try {
                name = cipher.reencrypt(r.name(), EncryptedClientField.AAD);
                contact = cipher.reencrypt(r.contact(), EncryptedClientField.AAD);
            } catch (IllegalStateException e) {
                bad.add(r.id());
                continue;
            }
            jdbc.sql("UPDATE bookings SET client_name = ?, client_contact = ? WHERE id = ?")
                    .params(name, contact, r.id()).update();
        }
        return rows;
    }

    public Status status() {
        Map<String, Long> used = new TreeMap<>();
        jdbc.sql("""
                SELECT split_part(v, '.', 2) AS kid, count(*) AS n
                FROM bookings CROSS JOIN LATERAL (VALUES (client_name), (client_contact)) AS t(v)
                GROUP BY 1
                """).query(rs -> { used.put(rs.getString("kid"), rs.getLong("n")); });
        List<String> removable = new TreeSet<>(keys.kids()).stream()
                .filter(k -> !k.equals(keys.activeKid()) && !used.containsKey(k)).toList();
        List<String> missing = used.keySet().stream().filter(k -> !keys.kids().contains(k)).toList();
        return new Status(keys.activeKid(), used, removable, missing);
    }

    public SigningStatus signingStatus() {
        Map<String, Long> used = new TreeMap<>();
        jdbc.sql("""
                SELECT CASE WHEN receipt_signature LIKE 'v1.%' THEN split_part(receipt_signature, '.', 2) ELSE :first END AS kid, count(*) AS n
                FROM payments WHERE receipt_signature IS NOT NULL GROUP BY 1
                """).param("first", KeyRing.FIRST_SIGNING_KID).query(rs -> { used.put(rs.getString("kid"), rs.getLong("n")); });
        List<String> missing = used.keySet().stream().filter(k -> !keys.verifyKeys().containsKey(k)).toList();
        return new SigningStatus(keys.signingKid(), used, keys.retiredSigningPrivates(), missing);
    }
}
