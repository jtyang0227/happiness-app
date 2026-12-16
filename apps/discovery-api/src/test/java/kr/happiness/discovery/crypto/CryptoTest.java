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
        return new DiscoveryProperties(null, null, null, null, new DiscoveryProperties.Crypto(dir, "k1"), null, null);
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
}
