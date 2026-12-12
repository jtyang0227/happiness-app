import type { LocalDate, LocalDateTime } from './envelope';

/** Spring MeetStatus — 상태 전환: PENDING → NEGOTIATING(수락) → CONFIRMED(날짜 확정) → COMPLETED, 언제든 CANCELLED */
export type MeetStatus = 'PENDING' | 'NEGOTIATING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

/** GET /meets, GET /meets/{id}, POST /meets — 래퍼 없음 */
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
  confirmedDate: LocalDate | null;
  confirmedTime: string | null;
  initialMessage: string | null;
  messageCount: number;
  createdAt: LocalDateTime | null;
  updatedAt: LocalDateTime | null;
}

/** POST /meets — 요청자는 로그인 회원. proposedDates는 내 가능 날짜로 저장된다 */
export interface MeetCreateRequest {
  receiverId: number;
  proposedDates?: LocalDate[] | null;
  locationName?: string | null;
  locationAddress?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  initialMessage?: string | null;
}

/** PUT /meets/{id}/location — 보낸 값으로 네 칸을 모두 덮어쓴다(빠진 칸은 null) */
export interface MeetLocationRequest {
  locationName?: string | null;
  locationAddress?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
}

/** GET /meets/{id}/availability — 키는 회원 id 문자열 */
export interface MeetAvailability {
  memberId: number;
  dates: LocalDate[];
  times: string[];
  updatedAt: LocalDateTime | null;
}
export type MeetAvailabilityMap = Record<string, MeetAvailability>;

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
