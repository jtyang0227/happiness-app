/** 콘텐츠 신고 — 래퍼 없음. 신고는 회원당 10분 5건 */
import type { LocalDateTime } from './envelope';

export type ReportReason = 'COPYRIGHT' | 'INAPPROPRIATE' | 'PRIVACY' | 'SPAM' | 'OTHER';
export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';

/** OTHER면 detail 필수 */
export interface ReportRequest {
  reason: ReportReason;
  detail?: string | null;
  evidenceUrl?: string | null;
}

export interface ReportResponse {
  id: number;
  photoId: number;
  reason: ReportReason | string;
  detail: string | null;
  evidenceUrl: string | null;
  status: ReportStatus | string;
  resolutionNote: string | null;
  reporterSeen: boolean;
  createdAt: LocalDateTime | null;
  resolvedAt: LocalDateTime | null;
}

/** 관리자 목록 — 댓글 신고면 comment* 채워짐 */
export interface AdminReportResponse {
  id: number;
  photo: { id: number; title: string; thumbnailUrl: string | null };
  reason: ReportReason | string;
  detail: string | null;
  evidenceUrl: string | null;
  reporterName: string;
  reporterEmail: string;
  reportedAt: LocalDateTime | null;
  status: ReportStatus | string;
  resolutionNote: string | null;
  commentId: number | null;
  commentContent: string | null;
  commentAuthorName: string | null;
}
