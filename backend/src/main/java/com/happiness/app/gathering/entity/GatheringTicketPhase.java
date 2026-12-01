package com.happiness.app.gathering.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

/**
 * 공연·전시 모임의 예매 단계(선예매·일반 예매 등) — PLANNING_gathering-performance-ticket.md.
 * 표 정의만 Spring 엔티티로 둔다(컷오버 전 스키마 주인은 Hibernate). API는 새 API(apps/api)에만 있다.
 */
@Entity
@Table(name = "gathering_ticket_phases", indexes = {
        @Index(name = "idx_gtp_gathering", columnList = "gathering_id"),
        @Index(name = "idx_gtp_opens_at", columnList = "opens_at")
})
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GatheringTicketPhase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "gathering_id", nullable = false)
    private Long gatheringId;

    @Column(nullable = false, length = 30)
    private String name;

    /** 오픈 시각 — 다른 모임 시각처럼 한국 시간 벽시계 */
    @Column(name = "opens_at", nullable = false)
    private LocalDateTime opensAt;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
