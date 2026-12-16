package kr.happiness.discovery.booking;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import kr.happiness.discovery.common.ApiException;
import kr.happiness.discovery.common.CurrentUser;
import kr.happiness.discovery.search.Photographer;
import kr.happiness.discovery.search.PhotographerRepository;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class BookingController {
    private final BookingService bookings;
    private final SlotService slots;
    private final AvailabilityRepository availability;
    private final BlockedDateRepository blocked;
    private final PhotographerRepository photographers;

    public BookingController(BookingService bookings, SlotService slots, AvailabilityRepository availability,
                             BlockedDateRepository blocked, PhotographerRepository photographers) {
        this.bookings = bookings;
        this.slots = slots;
        this.availability = availability;
        this.blocked = blocked;
        this.photographers = photographers;
    }

    public record BookingRequest(@NotNull Long photographerId, @NotNull Instant slotStart,
                                 @NotBlank @Size(max = 40) String clientName,
                                 @NotBlank @Size(max = 100) @Pattern(regexp = "^[0-9+\\-@._A-Za-z ]+$") String clientContact) {}

    public record RescheduleRequest(@NotNull Instant slotStart) {}

    public record AvailabilityRequest(@NotNull List<Integer> weekdays, @NotNull List<String> timeSlots,
                                      int slotMinutes, int bufferMinutes, int minLeadHours) {}

    @PostMapping("/api/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public BookingView request(@RequestBody @Validated BookingRequest r) {
        return bookings.request(CurrentUser.memberId(), r.photographerId(), r.slotStart(), r.clientName().strip(), r.clientContact().strip());
    }

    @GetMapping("/api/bookings")
    public List<BookingView> mine() {
        return bookings.mine(CurrentUser.memberId());
    }

    @GetMapping("/api/bookings/{id}")
    public BookingView get(@PathVariable long id) {
        return bookings.get(CurrentUser.memberId(), id);
    }

    @PostMapping("/api/bookings/{id}/cancel")
    public BookingView cancel(@PathVariable long id) {
        return bookings.cancel(CurrentUser.memberId(), id);
    }

    @PostMapping("/api/bookings/{id}/reschedule")
    public BookingView reschedule(@PathVariable long id, @RequestBody @Validated RescheduleRequest r) {
        return bookings.reschedule(CurrentUser.memberId(), id, r.slotStart());
    }

    @GetMapping("/api/photographers/{id}/slots")
    public List<SlotService.Slot> slots(@PathVariable long id, @RequestParam LocalDate from, @RequestParam LocalDate to) {
        if (!photographers.existsById(id)) throw ApiException.notFound("작가");
        return slots.slots(id, from, to, null);
    }

    @PutMapping("/api/photographers/{id}/availability")
    @Transactional
    public Availability saveAvailability(@PathVariable long id, @RequestBody AvailabilityRequest r) {
        ownPhotographer(id);
        Availability a = availability.findById(id).orElseGet(() -> Availability.defaults(id));
        a.update(r.weekdays(), r.timeSlots(), r.slotMinutes(), r.bufferMinutes(), r.minLeadHours());
        return availability.save(a);
    }

    @PostMapping("/api/photographers/{id}/blocked-dates/{date}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void block(@PathVariable long id, @PathVariable LocalDate date) {
        ownPhotographer(id);
        blocked.add(id, date);
    }

    @DeleteMapping("/api/photographers/{id}/blocked-dates/{date}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@PathVariable long id, @PathVariable LocalDate date) {
        ownPhotographer(id);
        blocked.remove(id, date);
    }

    public record ReviewRequest(boolean approve) {}

    @PostMapping("/api/admin/bookings/{id}/review")
    public BookingView review(@PathVariable long id, @RequestBody ReviewRequest r) {
        return bookings.review(id, r.approve());
    }

    private void ownPhotographer(long id) {
        Photographer p = photographers.findById(id).orElseThrow(() -> ApiException.notFound("작가"));
        if (!CurrentUser.isAdmin() && (p.getExternalMemberId() == null || p.getExternalMemberId() != CurrentUser.memberId())) {
            throw ApiException.forbidden();
        }
    }
}
