package kr.happiness.discovery.booking;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class BookingJobs {
    private static final Logger log = LoggerFactory.getLogger(BookingJobs.class);
    private final BookingService bookings;

    public BookingJobs(BookingService bookings) {
        this.bookings = bookings;
    }

    @Scheduled(fixedDelayString = "${discovery.booking.expire-interval-ms:60000}")
    void expire() {
        int n = bookings.expirePaymentHolds();
        if (n > 0) log.info("expired {} payment holds", n);
    }
}
