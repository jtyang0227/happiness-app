package com.happiness.app.calendar.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

/**
 * 캘린더 구독 주소 토큰(PLANNING_schedule-calendar-sync.md) — 회원당 1개, 원문은 발급 응답에만, DB엔 SHA-256 해시.
 * 표 정의만 Spring 엔티티로 둔다(컷오버 전 스키마 주인은 Hibernate). API는 새 API(apps/api)에만 있다.
 */
@Entity
@Table(name = "calendar_feed_tokens",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_calendar_feed_tokens_member", columnNames = "member_id"),
                @UniqueConstraint(name = "uk_calendar_feed_tokens_hash", columnNames = "token_hash")
        })
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CalendarFeedToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "member_id", nullable = false)
    private Long memberId;

    @Column(name = "token_hash", nullable = false, length = 64)
    private String tokenHash;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    /** 캘린더 앱이 마지막으로 가져간 시각(최대 1시간에 한 번 갱신) */
    @Column(name = "last_used_at")
    private LocalDateTime lastUsedAt;
}
