import type { LocalDateTime } from './envelope';

/** 공연·전시 모임의 예매 단계(모임 응답 `ticketPhases`) — PLANNING_gathering-performance-ticket.md */
export interface TicketPhase {
  id: number;
  name: string;
  /** 한국 시간 벽시계 */
  opensAt: LocalDateTime | null;
}

export interface SeatPlanItem {
  zone: string;
  note: string | null;
}

export type SeatViewMode = 'SEATED' | 'STANDING';

/** 예매 오픈 알림 시점 — 하루 전·1시간 전·10분 전 */
export type TicketAlertKind = 'DAY' | 'HOUR' | 'SOON';

export interface SeatPlan {
  viewMode: SeatViewMode;
  /** 순서 = 우선순위, 최대 5개 */
  items: SeatPlanItem[];
  /** 같이 앉을 인원(연석) 1~10 */
  togetherCount: number;
  /** 1순위 구역을 모임 구역 수요에 보탤지 */
  shared: boolean;
  booked: boolean;
  /** 켠 오픈 알림 시점(설정한 적 없으면 셋 다). [] = 알림 끔 */
  alerts: TicketAlertKind[];
  updatedAt: LocalDateTime | null;
}

/** 보낸 필드만 바뀐다 */
export interface SeatPlanRequest {
  viewMode?: SeatViewMode;
  items?: { zone: string; note?: string | null }[];
  togetherCount?: number;
  shared?: boolean;
  booked?: boolean;
  alerts?: TicketAlertKind[];
}

/** GET /gatherings/{id}/ticket — 래퍼 없음. 다른 사람 메모 원문·이름은 없다 */
export interface TicketSummary {
  gatheringId: number;
  /** 서버 시각(한국 시간 벽시계) — 기기 시계 보정용 */
  serverNow: LocalDateTime | null;
  vendor: string | null;
  url: string | null;
  phases: (TicketPhase & { passed: boolean })[];
  nextPhaseId: number | null;
  bookedCount: number;
  participantCount: number;
  zoneDemand: { zone: string; count: number }[];
  /** 내가 메모를 적을 수 있는지(참여·대기자·만든 사람) */
  canPlan: boolean;
  /** canPlan이면 내 메모(없으면 기본값), 아니면 null */
  myPlan: SeatPlan | null;
}
