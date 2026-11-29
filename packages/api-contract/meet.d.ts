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
