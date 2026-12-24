package kr.happiness.discovery.booking;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface BookingRepository extends JpaRepository<Booking, Long> {
    Optional<Booking> findByIdAndMemberId(Long id, Long memberId);

    List<Booking> findTop50ByMemberIdOrderByCreatedAtDesc(Long memberId);

    /** 기간과 겹치는 활성 예약(슬롯 계산용). */
    @Query("""
            SELECT b FROM Booking b
            WHERE b.photographerId = :photographerId AND b.status IN :statuses
              AND b.slotStart < :to AND b.occupiedUntil > :from
            """)
    List<Booking> findOverlapping(Long photographerId, Instant from, Instant to, Collection<BookingStatus> statuses);

    /** 결제 대기 만료 대상 id. 여러 서버가 같은 행을 잡지 않게 SKIP LOCKED. */
    @Query(value = """
            SELECT id FROM bookings
            WHERE status = 'PAYMENT_PENDING' AND payment_due_at < :now
            ORDER BY payment_due_at LIMIT :limit FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    List<Long> lockExpiredPaymentHolds(Instant now, int limit);

    /** 최근 요청자 행동(이상 탐지 특징). */
    @Query(value = """
            SELECT count(*) AS total,
                   count(DISTINCT photographer_id) AS photographers,
                   count(*) FILTER (WHERE status IN ('CANCELLED','EXPIRED')) AS cancelled
            FROM bookings WHERE member_id = :memberId AND created_at > :since
            """, nativeQuery = true)
    List<Object[]> recentActivity(Long memberId, Instant since);
}
