package kr.happiness.discovery.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import kr.happiness.discovery.config.DiscoveryProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class CryptoTest {
    static DiscoveryProperties props(String dir) {
        return new DiscoveryProperties(null, null, null, null, new DiscoveryProperties.Crypto(dir, "k1", "s1", "m1"), null, null);
    }

    static KeyRing ring(Path dir, String kid, String signingKid, String kemKid) {
        return new KeyRing(new DiscoveryProperties(null, null, null, null,
                new DiscoveryProperties.Crypto(dir.toString(), kid, signingKid, kemKid), null, null));
    }

    @Test
    void hybrid_kem_both_sides_derive_the_same_key() throws Exception {
        HybridKem.Keys k = HybridKem.generate();
        var e = HybridKem.encapsulate(k.x25519().getPublic(), k.mlKem().getPublic());
        var d = HybridKem.decapsulate(k.x25519().getPrivate(), k.mlKem().getPrivate(), e.x25519Encapsulation(), e.mlKemEncapsulation());
        assertThat(d.getEncoded()).isEqualTo(e.key().getEncoded()).hasSize(32);
        assertThat(e.mlKemEncapsulation()).hasSize(1088); // ML-KEM-768 캡슐 크기(FIPS 203)
        byte[] bad = e.mlKemEncapsulation().clone();
        bad[0] ^= 1; // ML-KEM은 틀린 캡슐에 오류 대신 다른 키를 준다(암묵적 거절)
        var other = HybridKem.decapsulate(k.x25519().getPrivate(), k.mlKem().getPrivate(), e.x25519Encapsulation(), bad);
        assertThat(Arrays.equals(other.getEncoded(), e.key().getEncoded())).isFalse();
    }

    @Test
    void field_round_trip_and_tamper_rejected() {
        FieldCipher c = new FieldCipher(new KeyRing(props("")));
        String enc = c.encrypt("010-1234-5678", "bookings.client");
        assertThat(enc).startsWith("v1.k1.").doesNotContain("1234");
        assertThat(c.decrypt(enc, "bookings.client")).isEqualTo("010-1234-5678");
        assertThat(c.encrypt("010-1234-5678", "bookings.client")).isNotEqualTo(enc); // 매번 새 IV
        char[] t = enc.toCharArray();
        t[t.length - 3] = t[t.length - 3] == 'A' ? 'B' : 'A';
        assertThatThrownBy(() -> c.decrypt(new String(t), "bookings.client")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> c.decrypt(enc, "members.email")).isInstanceOf(IllegalStateException.class); // 다른 칸으로 옮겨 붙이기
        assertThatThrownBy(() -> c.decrypt("plain text", "bookings.client")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void keys_on_disk_survive_restart_and_dek_is_never_plaintext(@TempDir Path dir) throws Exception {
        String enc = new FieldCipher(new KeyRing(props(dir.toString()))).encrypt("홍길동", "a");
        assertThat(new FieldCipher(new KeyRing(props(dir.toString()))).decrypt(enc, "a")).isEqualTo("홍길동");
        assertThat(Files.readAllBytes(dir.resolve("k1.dek")).length).isGreaterThan(1088 + 32); // 캡슐 + 감싼 키
        assertThat(Files.getPosixFilePermissions(dir.resolve("mlkem.key")).toString()).isEqualTo("[OWNER_READ, OWNER_WRITE]");
        // 다른 키 폴더로는 못 푼다
        assertThatThrownBy(() -> new FieldCipher(new KeyRing(props(Files.createTempDirectory("other").toString()))).decrypt(enc, "a"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void ml_dsa_signature_detects_any_change() {
        MlDsaSigner s = new MlDsaSigner(new KeyRing(props("")));
        String sig = s.sign("{\"amount\":300000}");
        assertThat(s.verify("{\"amount\":300000}", sig)).isTrue();
        assertThat(s.verify("{\"amount\":300001}", sig)).isFalse();
        assertThat(s.verify("{\"amount\":300000}", null)).isFalse();
        assertThat(s.verify("{\"amount\":300000}", "not-base64!")).isFalse();
    }

    @Test
    void signing_key_change_keeps_old_signatures_valid(@TempDir Path dir) throws Exception {
        String receipt = "{\"amount\":300000}";
        String old = new MlDsaSigner(ring(dir, "k1", "s1", "m1")).sign(receipt);
        assertThat(old).startsWith("v1.s1.");

        KeyRing rotated = ring(dir, "k1", "s2", "m1");
        MlDsaSigner s2 = new MlDsaSigner(rotated);
        assertThat(s2.sign(receipt)).startsWith("v1.s2.");
        assertThat(s2.verify(receipt, s2.sign(receipt))).isTrue();
        assertThat(s2.verify(receipt, old)).isTrue();
        assertThat(s2.verify(receipt, old.substring("v1.s1.".length()))).isTrue(); // 키 id가 없던 때의 서명은 s1로 본다
        assertThat(s2.verify(receipt, old.replace("v1.s1.", "v1.s2."))).isFalse(); // 키 id만 바꿔 끼우기
        assertThat(s2.verify(receipt, old.replace("v1.s1.", "v1.s9."))).isFalse(); // 모르는 키
        assertThat(s2.verify(receipt, "v2" + old.substring(2))).isFalse();
        assertThat(rotated.retiredSigningPrivates()).containsExactly("s1");

        Files.delete(dir.resolve("mldsa.key")); // 옛 개인키를 치워도 공개키로 검증한다
        KeyRing after = ring(dir, "k1", "s2", "m1");
        assertThat(new MlDsaSigner(after).verify(receipt, old)).isTrue();
        assertThat(after.retiredSigningPrivates()).isEmpty();

        Files.delete(dir.resolve("mldsa.pub")); // 새어 나간 키는 .pub까지 치우면 그 키의 서명을 더는 믿지 않는다
        assertThat(new MlDsaSigner(ring(dir, "k1", "s2", "m1")).verify(receipt, old)).isFalse();
    }

    @Test
    void half_missing_key_pair_stops_instead_of_overwriting(@TempDir Path dir) throws Exception {
        ring(dir, "k1", "s1", "m1");
        String pub = Files.readString(dir.resolve("mldsa.pub"));
        Files.delete(dir.resolve("mldsa.key"));
        assertThatThrownBy(() -> ring(dir, "k1", "s1", "m1")).isInstanceOf(IllegalStateException.class).hasMessageContaining("mldsa.pub");
        assertThat(Files.readString(dir.resolve("mldsa.pub"))).isEqualTo(pub);
    }

    @Test
    void kem_key_change_rewraps_data_keys_and_old_kem_key_can_be_removed(@TempDir Path dir) throws Exception {
        String enc1 = new FieldCipher(ring(dir, "k1", "s1", "m1")).encrypt("홍길동", "a");
        String enc2 = new FieldCipher(ring(dir, "k2", "s1", "m1")).encrypt("김철수", "a");
        byte[] before = Files.readAllBytes(dir.resolve("k1.dek"));

        KeyRing m2 = ring(dir, "k2", "s1", "m2");
        assertThat(m2.retiredKemKids()).containsExactly("m1");
        assertThat(Files.readAllBytes(dir.resolve("k1.dek"))).isNotEqualTo(before);
        assertThat(Files.getPosixFilePermissions(dir.resolve("k1.dek")).toString()).isEqualTo("[OWNER_READ, OWNER_WRITE]");

        for (String f : new String[] {"x25519.key", "x25519.pub", "mlkem.key", "mlkem.pub"}) Files.delete(dir.resolve(f));
        KeyRing after = ring(dir, "k2", "s1", "m2");
        assertThat(after.retiredKemKids()).isEmpty();
        assertThat(new FieldCipher(after).decrypt(enc1, "a")).isEqualTo("홍길동");
        assertThat(new FieldCipher(after).decrypt(enc2, "a")).isEqualTo("김철수");
        try (var left = Files.list(dir)) {
            assertThat(left.map(f -> f.getFileName().toString())).noneMatch(n -> n.endsWith(".tmp"));
        }
        // 봉투 파일의 이름만 바꿔 다른 키인 척하면 켜지지 않는다
        Files.copy(dir.resolve("k1.dek"), dir.resolve("k2.dek"), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        assertThatThrownBy(() -> ring(dir, "k2", "s1", "m2")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void envelope_written_before_kem_ids_still_opens_and_is_upgraded(@TempDir Path dir) throws Exception {
        KeyRing first = ring(dir, "k1", "s1", "m1");
        byte[] dek = new byte[32];
        dek[0] = 7;
        // 옛 형식: 머리말 없이 [길이·값] 네 개, 추가 인증 값은 "dek"
        var e = HybridKem.encapsulate(first.x25519Public(), first.mlKemPublic());
        byte[] iv = new byte[12];
        var c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        c.init(javax.crypto.Cipher.ENCRYPT_MODE, e.key(), new javax.crypto.spec.GCMParameterSpec(128, iv));
        c.updateAAD("dek".getBytes());
        try (var out = new java.io.DataOutputStream(Files.newOutputStream(dir.resolve("old.dek")))) {
            for (byte[] part : new byte[][] {e.x25519Encapsulation(), e.mlKemEncapsulation(), iv, c.doFinal(dek)}) {
                out.writeInt(part.length);
                out.write(part);
            }
        }
        assertThat(ring(dir, "k1", "s1", "m1").dataKey("old").getEncoded()).isEqualTo(dek);
        assertThat(ring(dir, "k1", "s1", "m2").dataKey("old").getEncoded()).isEqualTo(dek);
        assertThat(ring(dir, "k1", "s1", "m2").dataKey("old").getEncoded()).isEqualTo(dek);
    }

    @Test
    void servers_starting_together_on_an_empty_folder_share_the_same_keys(@TempDir Path dir) throws Exception {
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(4)) {
            var rings = pool.invokeAll(java.util.Collections.<java.util.concurrent.Callable<KeyRing>>nCopies(4, () -> ring(dir, "k1", "s1", "m1")));
            byte[] dek = rings.getFirst().get().dataKey("k1").getEncoded();
            for (var r : rings) {
                assertThat(r.get().dataKey("k1").getEncoded()).isEqualTo(dek);
                assertThat(r.get().signing().getPublic()).isEqualTo(rings.getFirst().get().signing().getPublic());
            }
        }
    }
}
