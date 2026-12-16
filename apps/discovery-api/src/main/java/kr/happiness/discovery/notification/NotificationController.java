package kr.happiness.discovery.notification;

import java.time.Instant;
import java.util.List;
import kr.happiness.discovery.common.CurrentUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
    private final NotificationRepository notifications;

    public NotificationController(NotificationRepository notifications) {
        this.notifications = notifications;
    }

    public record View(long id, long bookingId, String type, String message, Instant createdAt) {}

    @GetMapping
    public List<View> mine() {
        return notifications.findTop50ByRecipientMemberIdOrderByCreatedAtDesc(CurrentUser.memberId()).stream()
                .map(n -> new View(n.getId(), n.getBookingId(), n.getType(), n.getMessage(), n.getCreatedAt())).toList();
    }
}
