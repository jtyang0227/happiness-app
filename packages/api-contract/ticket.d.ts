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

/** 예매 준비 체크리스트 — 예매처 로그인·본인인증·결제수단·회차·같이 갈 인원·팬클럽 인증 */
export type TicketChecklistKey = 'LOGIN' | 'VERIFY' | 'PAYMENT' | 'ROUND' | 'TOGETHER' | 'FANCLUB';

/** 예매 결과 — 됐어요·실패·취소표 기다려요 (null = 아직) */
export type TicketResultState = 'GOT' | 'FAILED' | 'WAITING';
export interface TicketResult {
  state: TicketResultState;
  /** 됐어요일 때만 */
  zone: string | null;
  count: number | null;
}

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
  /** 끝낸 준비 항목 */
  checklist: TicketChecklistKey[];
  result: TicketResult | null;
  /** 회차 메모(예: 12/20 토 18시) */
  round: string | null;
  /** 가격대 메모(예: R석 15만원까지) */
  price: string | null;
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
  checklist?: TicketChecklistKey[];
  /** null = 아직으로 되돌리기. 결과를 보내면 booked도 맞춰진다(GOT = true) */
  result?: { state: TicketResultState; zone?: string | null; count?: number | null } | null;
  /** 40자 이하, null·빈 값 = 지우기 */
  round?: string | null;
  price?: string | null;
}

/** GET /gatherings/{id}/ticket/vendor-time — 래퍼 없음. 허용 목록 밖·실패면 available false */
export interface VendorTime {
  available: boolean;
  host: string | null;
  /** 예매처 시계 - 우리 서버 시계(ms), 약 ±1초 */
  offsetMs: number | null;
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
  /** 참여·대기자·만든 사람의 결과 수 */
  resultCounts: { got: number; failed: number; waiting: number };
  /** 공유를 켠 사람의 결과만(이름·상태·구역) */
  results: (TicketResult & { name: string; mine: boolean })[];
  /** 예매 매니저 — 모임 사람 수(참여·대기·만든 사람) */
  memberCount: number;
  /** 그중 좌석 1순위를 하나라도 적은 사람 수 */
  plannedCount: number;
  /** 만든 사람만 — 다시 묻기(nudge) 가능 */
  canNudge: boolean;
  /** 내가 메모를 적을 수 있는지(참여·대기자·만든 사람) */
  canPlan: boolean;
  /** canPlan이면 내 메모(없으면 기본값), 아니면 null */
  myPlan: SeatPlan | null;
}

/** POST /gatherings/{id}/ticket/nudge — 만든 사람만, 같은 종류 6시간에 한 번(429) */
export interface TicketNudgeRequest {
  /** PLAN = 좌석 1순위 안 적은 사람, RESULT = 결과 안 적은 사람 */
  kind: 'PLAN' | 'RESULT';
}
export interface TicketNudgeResult {
  sent: number;
}

/** 예매 공지에서 읽은 예매 단계 — opensAt "YYYY-MM-DDTHH:mm"(한국 시간) */
export interface NoticePhase {
  name: string;
  opensAt: string;
}

/** POST /gatherings/ticket-notice — 래퍼 없음. 저장하지 않는다, 사람이 확인하고 칸에 채운다 */
export interface TicketNotice {
  /** AI = Gemini, BASIC = 날짜 규칙(키 없음·AI 실패) */
  source: 'AI' | 'BASIC';
  title: string;
  venue: string;
  /** "YYYY-MM-DDTHH:mm", 모르면 "" */
  startDateTime: string;
  endDateTime: string;
  vendor: string;
  ticketUrl: string;
  phases: NoticePhase[];
  warnings: string[];
}
