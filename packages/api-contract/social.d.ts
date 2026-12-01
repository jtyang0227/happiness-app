import type { LocalDateTime } from './envelope';

/** InquiryController — 수신함 항목(래퍼 없음). 읽음 여부 키는 `isRead`(Spring Jackson이 그대로 낸 이름) */
export interface InquiryResponse {
  id: number;
  receiverMemberId: number;
  senderName: string;
  senderEmail: string;
  shootType: string | null;
  shootDate: string | null;
  budget: string | null;
  message: string;
  sourceSeriesId: number | null;
  /** 출처 작업 제목(삭제됐으면 null) */
  sourceSeriesTitle: string | null;
  isRead: boolean;
  createdAt: LocalDateTime | null;
}

export interface InquiryRequest {
  receiverMemberId: number;
  senderName: string;
  senderEmail: string;
  message: string;
  shootType?: string | null;
  shootDate?: string | null;
  budget?: string | null;
  sourceSeriesId?: number | null;
}

/** CommentController — 최상위 댓글에 답글을 붙여 돌려준다 */
export interface CommentResponse {
  id: number;
  photoId: number;
  memberId: number;
  memberName: string;
  memberAvatarUrl: string | null;
  content: string;
  parentId: number | null;
  createdAt: LocalDateTime | null;
  replies: CommentResponse[];
}

export interface FollowCounts { followerCount: number; followingCount: number }

/** AI 어시스턴트 — 대화 기록은 클라이언트만 들고 매번 보낸다(최근 20턴, 메시지 2000자) */
export interface AssistantRequest {
  message: string;
  history?: { role: 'user' | 'model'; content: string }[];
}

/** GET /blocks — 내 차단 목록(연락처 없음) */
export interface BlockedMember {
  memberId: number;
  name: string;
  profileName: string | null;
  avatarUrl: string | null;
  blockedAt: string | null;
}
