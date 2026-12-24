package kr.happiness.discovery.booking;

import java.time.LocalDate;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class BlockedDateRepository {
    private final JdbcClient jdbc;

    public BlockedDateRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Set<LocalDate> between(long photographerId, LocalDate from, LocalDate to) {
        return Set.copyOf(jdbc.sql("""
                SELECT blocked_date FROM photographer_blocked_dates
                WHERE photographer_id = :p AND blocked_date BETWEEN :from AND :to
                """).param("p", photographerId).param("from", from).param("to", to).query(LocalDate.class).list());
    }

    public void add(long photographerId, LocalDate date) {
        jdbc.sql("INSERT INTO photographer_blocked_dates (photographer_id, blocked_date) VALUES (:p, :d) ON CONFLICT DO NOTHING")
                .param("p", photographerId).param("d", date).update();
    }

    public void remove(long photographerId, LocalDate date) {
        jdbc.sql("DELETE FROM photographer_blocked_dates WHERE photographer_id = :p AND blocked_date = :d")
                .param("p", photographerId).param("d", date).update();
    }
}
