/**
 * SNAPDAY 월간 출사 투표·공휴일(서버 `outing/`) — 전부 래퍼 없는 JSON.
 * 조회는 공개(로그인하면 내 응답이 붙는다), 응답은 로그인 회원, 만들기·마감·확정·공휴일 관리는 관리자.
 */
import type { LocalDateTime } from './envelope';

export type OutingPollStatus = 'OPEN' | 'CLOSED' | 'CONFIRMED';
export type OutingDayKind = 'SAT' | 'SUN' | 'HOLIDAY' | 'WEEKDAY';
export type OutingAvailability = 'AVAILABLE' | 'UNAVAILABLE';

/** 목록·상세 공통 */
export interface OutingPollSummary {
  id: number;
  year: number;
  /** 1~12 */
  month: number;
  title: string;
  description: string | null;
  region: string | null;
  status: OutingPollStatus | string;
  /** OPEN이면서 지금이 시작~마감 사이일 때만 true — 응답 버튼은 이 값으로 */
  votingOpen: boolean;
  startsAt: LocalDateTime | null;
  endsAt: LocalDateTime | null;
  minParticipants: number | null;
  maxParticipants: number | null;
  confirmedOptionId: number | null;
  /** 확정으로 만들어진 모임 */
  gatheringId: number | null;
  createdBy: number;
  createdAt: LocalDateTime | null;
}

/** `GET /outing/polls?year=` — 월 순서 */
export interface OutingPollListItem extends OutingPollSummary {
  voterCount: number;
  optionCount: number;
  /** YYYY-MM-DD, 확정 전 null */
  confirmedDate: string | null;
}

export interface OutingPollOption {
  id: number;
  /** YYYY-MM-DD */
  date: string | null;
  dayKind: OutingDayKind | string;
  /** 공휴일 이름 */
  label: string | null;
  available: number;
  unavailable: number;
  /** 내 응답 — 비로그인·미응답이면 null */
  mine: OutingAvailability | string | null;
}

/** 상세 — 응답·후보 추가/삭제·마감·다시 열기도 이 모양을 돌려준다 */
export interface OutingPollDetail extends OutingPollSummary {
  voterCount: number;
  options: OutingPollOption[];
  /** 가능 인원 최다 후보 id(동률 모두, 최소 인원 미달 제외) */
  recommended: number[];
  myRespondedAt: LocalDateTime | null;
}

/** 관리자 — year·month 필수(같은 달 투표가 있으면 409). 기본값: 제목 "YYYY년 M월 출사", 지금부터 그 달 1일까지(이미 지났으면 7일) */
export interface OutingPollCreateRequest {
  year: number;
  month: number;
  title?: string | null;
  description?: string | null;
  region?: string | null;
  /** LocalDateTime */
  startsAt?: string | null;
  endsAt?: string | null;
  minParticipants?: number | null;
  maxParticipants?: number | null;
}

/** 보낸 키만 바꾼다(title·endsAt은 null이면 그대로) */
export interface OutingPollUpdateRequest {
  title?: string | null;
  description?: string | null;
  region?: string | null;
  endsAt?: string | null;
  minParticipants?: number | null;
  maxParticipants?: number | null;
}

/** availability null = 그 날짜 응답 지우기 */
export interface OutingVoteRequest {
  votes: { optionId: number; availability: OutingAvailability | null }[];
}

/** 확정 → 모임 만들기(이미 확정이면 409). 시각은 HH:mm, 지난 시각이면 400 */
export interface OutingConfirmRequest {
  optionId: number;
  location: string;
  startTime: string;
  endTime: string;
  title?: string | null;
  maxParticipants?: number | null;
  description?: string | null;
}

export interface OutingConfirmResult {
  pollId: number;
  gatheringId: number;
}

/** 미응답 리마인드 — 보낸 사람 수 */
export interface OutingRemindResult {
  sent: number;
}

export interface PublicHoliday {
  /** YYYY-MM-DD */
  date: string | null;
  name: string;
  substitute: boolean;
  /** API(공공데이터) | MANUAL(직접 등록) */
  source: 'API' | 'MANUAL' | string;
}

export interface HolidayRequest {
  /** YYYY-MM-DD */
  date: string;
  name: string;
  substitute?: boolean;
}

/** 공공데이터 가져오기 — HOLIDAY_API_KEY 없으면 503 */
export interface HolidayImportResult {
  year: number;
  imported: number;
}
