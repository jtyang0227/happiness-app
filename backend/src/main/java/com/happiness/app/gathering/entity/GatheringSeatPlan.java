package com.happiness.app.gathering.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

/**
 * 공연·전시 모임의 내 좌석 우선순위 메모(회원당 모임 1개) — PLANNING_gathering-performance-ticket.md.
 * 표 정의만 Spring 엔티티로 둔다(컷오버 전 스키마 주인은 Hibernate). API는 새 API(apps/api)에만 있다.
 */
@Entity
@Table(name = "gathering_seat_plans",
        uniqueConstraints = @UniqueConstraint(name = "uk_gathering_seat_plans", columnNames = {"gathering_id", "member_id"}))
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GatheringSeatPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "gathering_id", nullable = false)
    private Long gatheringId;

    @Column(name = "member_id", nullable = false)
    private Long memberId;

    /** SEATED(지정석) | STANDING(스탠딩) */
    @Column(name = "view_mode", length = 10)
    private String viewMode;

    /** [{"zone","note"}] 최대 5개, 순서 = 우선순위 */
    @Column(name = "items_json", columnDefinition = "TEXT")
    private String itemsJson;

    @Column(name = "together_count")
    private Integer togetherCount;

    /** 1순위 구역을 모임 구역 수요에 보탤지 */
    private Boolean shared;

    /** 예매했어요 */
    private Boolean booked;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
