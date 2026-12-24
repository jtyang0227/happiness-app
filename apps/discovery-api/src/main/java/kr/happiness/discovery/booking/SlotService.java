package kr.happiness.discovery.booking;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import kr.happiness.discovery.common.ApiException;
import kr.happiness.discovery.config.DiscoveryProperties;
import org.springframework.stereotype.Service;

/**
 * 가용 슬롯 = 작가 요일·시간 칸 − 차단 날짜 − 최소 예약 시간 이전 − 활성 예약(버퍼 포함)과 겹치는 칸.
 * 시간 계산은 작가 현지(Asia/Seoul), 저장·응답은 UTC Instant.
 */
@Service
public class SlotService {
    public record Slot(Instant start, Instant end, boolean available) {}

    public record SlotWindow(Instant start, Instant end, Instant occupiedUntil) {}

    private static final Set<BookingStatus> ACTIVE = EnumSet.of(BookingStatus.REQUESTED, BookingStatus.PAYMENT_PENDING,
            BookingStatus.CONFIRMED, BookingStatus.HELD_FOR_REVIEW);
    static final int MAX_RANGE_DAYS = 62;

    private final AvailabilityRepository availability;
    private final BlockedDateRepository blocked;
    private final BookingRepository bookings;
    private final Clock clock;
    private final ZoneId zone;

    public SlotService(AvailabilityRepository availability, BlockedDateRepository blocked, BookingRepository bookings,
                       Clock clock, DiscoveryProperties props) {
        this.availability = availability;
        this.blocked = blocked;
        this.bookings = bookings;
        this.clock = clock;
        this.zone = ZoneId.of(props.booking().zone());
    }

    public Availability settings(long photographerId) {
        return availability.findById(photographerId).orElseGet(() -> Availability.defaults(photographerId));
    }

    public List<Slot> slots(long photographerId, LocalDate from, LocalDate to, Long ignoreBookingId) {
        if (to.isBefore(from)) throw ApiException.badRequest("기간을 확인해 주세요.");
        if (Duration.between(from.atStartOfDay(), to.atStartOfDay()).toDays() > MAX_RANGE_DAYS) {
            throw ApiException.badRequest("한 번에 " + MAX_RANGE_DAYS + "일까지만 볼 수 있어요.");
        }
        Availability a = settings(photographerId);
        Set<LocalDate> blockedDates = blocked.between(photographerId, from, to);
        Instant rangeStart = from.atStartOfDay(zone).toInstant();
        Instant rangeEnd = to.plusDays(1).atStartOfDay(zone).toInstant().plus(Duration.ofMinutes(a.getSlotMinutes() + a.getBufferMinutes()));
        List<Booking> taken = bookings.findOverlapping(photographerId, rangeStart.minus(Duration.ofHours(12)), rangeEnd, ACTIVE).stream()
                .filter(b -> !b.getId().equals(ignoreBookingId)).toList();
        Instant earliest = clock.instant().plus(Duration.ofHours(a.getMinLeadHours()));

        List<Slot> out = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            if (!a.days().contains(d.getDayOfWeek()) || blockedDates.contains(d)) continue;
            for (LocalTime t : a.times()) {
                SlotWindow w = window(a, d.atTime(t).atZone(zone).toInstant());
                if (w.start().isBefore(earliest)) continue;
                boolean free = taken.stream().noneMatch(b -> b.getSlotStart().isBefore(w.occupiedUntil()) && b.getOccupiedUntil().isAfter(w.start()));
                out.add(new Slot(w.start(), w.end(), free));
            }
        }
        return out;
    }

    /** 요청한 시작 시각이 작가가 연 칸인지 확인하고 창(끝·버퍼)을 돌려준다. 겹침은 DB 제외 제약이 최종 판단. */
    public SlotWindow validate(long photographerId, Instant start, Long ignoreBookingId) {
        LocalDate date = start.atZone(zone).toLocalDate();
        boolean offered = slots(photographerId, date, date, ignoreBookingId).stream().anyMatch(s -> s.start().equals(start));
        if (!offered) throw ApiException.badRequest("작가가 열어 둔 예약 시간이 아니에요. 가능한 시간을 다시 확인해 주세요.");
        return window(settings(photographerId), start);
    }

    private static SlotWindow window(Availability a, Instant start) {
        Instant end = start.plus(Duration.ofMinutes(a.getSlotMinutes()));
        return new SlotWindow(start, end, end.plus(Duration.ofMinutes(a.getBufferMinutes())));
    }

    public ZoneId zone() { return zone; }
}
