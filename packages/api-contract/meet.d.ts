import type { LocalDateTime } from './envelope';

/** GET/POST /meets/{id}/messages — 래퍼 없음 */
export interface MeetMessageResponse {
  id: number;
  meetId: number;
  senderId: number;
  senderName: string;
  senderAvatar: string | null;
  content: string;
  createdAt: LocalDateTime | null;
}

export type MeetStatus = 'PENDING' | 'NEGOTIATING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

/** 약속 — 래퍼 없음. 요청자·수신자 외 403 */
export interface MeetResponse {
  id: number;
  status: MeetStatus | string;
  requesterId: number;
  requesterName: string;
  requesterAvatarUrl: string | null;
  requesterProfileName: string | null;
  receiverId: number;
  receiverName: string;
  receiverAvatarUrl: string | null;
  receiverProfileName: string | null;
  locationName: string | null;
  locationAddress: string | null;
  locationLat: number | null;
  locationLng: number | null;
  /** 'YYYY-MM-DD' */
  confirmedDate: string | null;
  confirmedTime: string | null;
  initialMessage: string | null;
  messageCount: number;
  createdAt: LocalDateTime | null;
  updatedAt: LocalDateTime | null;
}

export interface MeetCreateRequest {
  receiverId: number;
  /** 'YYYY-MM-DD' 목록 — 요청자 가용일로 저장 */
  proposedDates?: string[] | null;
  locationName?: string | null;
  locationAddress?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  initialMessage?: string | null;
}

export interface MeetLocationRequest {
  locationName?: string | null;
  locationAddress?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
}

/** GET /meets/{id}/availability — 키는 회원 id 문자열 */
export interface MeetAvailabilityEntry {
  memberId: number;
  dates: string[];
  times: string[];
  updatedAt: LocalDateTime | null;
}
export type MeetAvailabilityMap = Record<string, MeetAvailabilityEntry>;
