package kr.happiness.discovery.booking;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import kr.happiness.discovery.common.ApiException;

@Entity
@Table(name = "photographer_availability")
public class Availability {
    @Id
    @Column(name = "photographer_id")
    private Long photographerId;

    @Column(nullable = false, length = 20)
    private String weekdays = "1,2,3,4,5,6";

    @Column(name = "time_slots", nullable = false, length = 200)
    private String timeSlots = "10:00,14:00,17:00";

    @Column(name = "slot_minutes", nullable = false)
    private int slotMinutes = 120;

    @Column(name = "buffer_minutes", nullable = false)
    private int bufferMinutes = 30;

    @Column(name = "min_lead_hours", nullable = false)
    private int minLeadHours = 2;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected Availability() {}

    /** 설정이 없는 작가의 기본값. */
    public static Availability defaults(Long photographerId) {
        Availability a = new Availability();
        a.photographerId = photographerId;
        return a;
    }

    public void update(List<Integer> days, List<String> slots, int slotMinutes, int bufferMinutes, int minLeadHours) {
        if (days.isEmpty() || days.stream().anyMatch(d -> d < 1 || d > 7)) throw ApiException.badRequest("요일은 1(월)~7(일)이에요.");
        if (slots.isEmpty() || slots.size() > 12) throw ApiException.badRequest("시간 칸은 1~12개예요.");
        for (String s : slots) {
            try {
                LocalTime.parse(s);
            } catch (Exception e) {
                throw ApiException.badRequest("시간은 HH:MM 형식이에요.");
            }
        }
        if (slotMinutes < 30 || slotMinutes > 600 || bufferMinutes < 0 || bufferMinutes > 240 || minLeadHours < 0 || minLeadHours > 720) {
            throw ApiException.badRequest("촬영 시간·버퍼·최소 예약 시간을 확인해 주세요.");
        }
        this.weekdays = days.stream().distinct().sorted().map(String::valueOf).collect(Collectors.joining(","));
        this.timeSlots = slots.stream().map(LocalTime::parse).distinct().sorted().map(LocalTime::toString).collect(Collectors.joining(","));
        this.slotMinutes = slotMinutes;
        this.bufferMinutes = bufferMinutes;
        this.minLeadHours = minLeadHours;
        this.updatedAt = Instant.now();
    }

    public Set<DayOfWeek> days() {
        return Arrays.stream(weekdays.split(",")).map(String::trim).map(Integer::parseInt).map(DayOfWeek::of).collect(Collectors.toSet());
    }

    public List<LocalTime> times() {
        return Arrays.stream(timeSlots.split(",")).map(String::trim).map(LocalTime::parse).sorted().toList();
    }

    public Long getPhotographerId() { return photographerId; }
    public int getSlotMinutes() { return slotMinutes; }
    public int getBufferMinutes() { return bufferMinutes; }
    public int getMinLeadHours() { return minLeadHours; }
    public String getWeekdays() { return weekdays; }
    public String getTimeSlots() { return timeSlots; }
}
