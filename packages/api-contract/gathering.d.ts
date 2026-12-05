import type { LocalDateTime } from './envelope';
import type { TicketPhase } from './ticket';

/** Spring Data PageImpl 직렬화 모양(래퍼 없음) — content가 목록 */
export interface SpringPage<T> {
  content: T[];
  totalPages: number;
  totalElements: number;
  last: boolean;
  size: number;
  number: number;
  numberOfElements: number;
  first: boolean;
  empty: boolean;
  pageable?: unknown;
  sort?: unknown;
}

export type GatheringStatus = 'RECRUITING' | 'RECRUITMENT_CLOSED' | 'SCHEDULED' | 'ONGOING' | 'ENDED';

/** 모임 응답 — 래퍼 없음. 시각은 한국 시간 벽시계(LocalDateTime) */
export interface GatheringResponse {
  id: number;
  title: string;
  description: string | null;
  detailDescription: string | null;
  location: string;
  startDateTime: LocalDateTime | null;
  endDateTime: LocalDateTime | null;
  maxParticipants: number;
  minParticipants: number | null;
  recruitmentEndDateTime: LocalDateTime | null;
  status: GatheringStatus | string;
  thumbnailUrl: string | null;
  preparationNote: string | null;
  fee: string | null;
  shootTheme: string | null;
  locationIntro: string | null;
  referenceImageUrl: string | null;
  /** 콤마 구분 */
  hashtags: string | null;
  createdBy: number;
  createdAt: LocalDateTime | null;
  spotId: number | null;
  spotName: string | null;
  spotRegion: string | null;
  spotLat: number | null;
  spotLng: number | null;
  beginnerFriendly: boolean;
  portraitConsentRule: boolean;
  participantCount: number;
  waitingCount: number;
  category: 'OUTING' | 'PERFORMANCE';
  ticketVendor: string | null;
  ticketUrl: string | null;
  ticketPhases: TicketPhase[];
}

/** `GET /gatherings/my` 항목 — 내가 만든 모임이면 CREATOR */
export interface MyGatheringResponse extends GatheringResponse {
  myStatus: 'PARTICIPATING' | 'WAITING' | 'CREATOR' | string;
}

export interface GatheringParticipant {
  id: number;
  memberId: number;
  status: 'PARTICIPATING' | 'WAITING' | 'NOT_PARTICIPATING' | 'CANCELLED' | string;
  /** 미참여 사유 — 만든 사람 화면에서만 */
  reason: string | null;
  joinedAt: LocalDateTime | null;
}

/** 만든 사람 전용 참여자 목록 */
export interface GatheringParticipants {
  participating: GatheringParticipant[];
  waiting: GatheringParticipant[];
  notParticipating: GatheringParticipant[];
  participantCount: number;
  waitingCount: number;
  maxParticipants: number;
}

/** 생성·수정 본문. 시각은 'YYYY-MM-DDTHH:mm(:ss)' 벽시계. ticketPhases는 보내면 교체, 출사로 바꾸면 예매 정보 삭제 */
export interface GatheringRequest {
  title?: string | null; description?: string | null; detailDescription?: string | null; location?: string | null;
  startDateTime?: string | null; endDateTime?: string | null; maxParticipants?: number | null; minParticipants?: number | null;
  recruitmentEndDateTime?: string | null; thumbnailUrl?: string | null; preparationNote?: string | null; fee?: string | null;
  shootTheme?: string | null; locationIntro?: string | null; referenceImageUrl?: string | null; hashtags?: string | null;
  spotId?: number | null; beginnerFriendly?: boolean | null; portraitConsentRule?: boolean | null;
  category?: 'OUTING' | 'PERFORMANCE' | null; ticketVendor?: string | null; ticketUrl?: string | null;
  ticketPhases?: { name: string; opensAt: string }[] | null;
}
