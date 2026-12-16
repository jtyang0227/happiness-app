package kr.happiness.discovery.booking;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** 예약 상태 기계. 표에 없는 전이는 409. */
public enum BookingStatus {
    HELD_FOR_REVIEW, REQUESTED, PAYMENT_PENDING, CONFIRMED, CANCELLED, EXPIRED;

    private static final Map<BookingStatus, Set<BookingStatus>> NEXT = Map.of(
            HELD_FOR_REVIEW, EnumSet.of(REQUESTED, CANCELLED),
            REQUESTED, EnumSet.of(PAYMENT_PENDING, CANCELLED),
            PAYMENT_PENDING, EnumSet.of(CONFIRMED, CANCELLED, EXPIRED),
            CONFIRMED, EnumSet.of(CANCELLED),
            CANCELLED, EnumSet.noneOf(BookingStatus.class),
            EXPIRED, EnumSet.noneOf(BookingStatus.class));

    public boolean canMoveTo(BookingStatus next) {
        return NEXT.get(this).contains(next);
    }

    /** 슬롯을 차지하는 상태(DB 제외 제약의 WHERE와 같아야 한다). */
    public boolean active() {
        return this == REQUESTED || this == PAYMENT_PENDING || this == CONFIRMED || this == HELD_FOR_REVIEW;
    }
}
