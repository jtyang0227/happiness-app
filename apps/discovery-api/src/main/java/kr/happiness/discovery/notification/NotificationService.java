package kr.happiness.discovery.notification;

import kr.happiness.discovery.booking.Booking;
import kr.happiness.discovery.booking.BookingRepository;
import kr.happiness.discovery.search.PhotographerRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
    private final NotificationRepository notifications;
    private final BookingRepository bookings;
    private final PhotographerRepository photographers;

    public NotificationService(NotificationRepository notifications, BookingRepository bookings, PhotographerRepository photographers) {
        this.notifications = notifications;
        this.bookings = bookings;
        this.photographers = photographers;
    }

    /** 예약자와 작가(해피니스 회원이 연결된 경우) 둘 다에게. 문구에 연락처를 넣지 않는다. */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void notifyBoth(long bookingId, String type, String toClient, String toPhotographer) {
        Booking b = bookings.findById(bookingId).orElseThrow();
        notifications.save(new Notification(b.getMemberId(), bookingId, type, toClient));
        photographers.findById(b.getPhotographerId()).map(p -> p.getExternalMemberId()).ifPresent(owner ->
                notifications.save(new Notification(owner, bookingId, type, toPhotographer)));
    }
}
