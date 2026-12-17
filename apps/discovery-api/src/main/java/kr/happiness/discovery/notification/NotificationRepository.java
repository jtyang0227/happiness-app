package kr.happiness.discovery.notification;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationRepository extends JpaRepository<Notification, Long> {
    List<Notification> findTop50ByRecipientMemberIdOrderByCreatedAtDesc(Long memberId);

    List<Notification> findByBookingIdOrderById(Long bookingId);
}
