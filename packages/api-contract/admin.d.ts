import type { LocalDateTime } from './envelope';

/** 어드민 API(dist/admin-main.js) GET /admin/members 항목 — 연락처는 마스킹 */
export interface AdminMemberDto {
  id: number;
  name: string;
  email: string | null;
  tel: string | null;
  profileName: string | null;
  authority: string;
  status: string;
  suspendReason: string | null;
  suspendUntil: LocalDateTime | null;
  suspendedAt: LocalDateTime | null;
  verifiedAt: LocalDateTime | null;
  createdAt: LocalDateTime | null;
  photoCount: number;
  seriesCount: number;
  inquiryCount: number;
  portfolioCount: number;
  provider: string | null;
  verified: boolean;
}

// ── 앱 웹 /admin (같은 API) ──────────────────────────────────────────────

/** GET /admin/ops/stats — ApiResponse로 감싼다 */
export interface AdminOpsStats {
  members: number; newMembers: number; suspended: number;
  photos: number; newPhotos: number;
  inquiries: number; unreadInquiries: number;
  bookings: number; requestedBookings: number;
  gatherings: number; recruiting: number;
  pendingReports: number;
}

/** 운영 목록 페이지(ApiResponse 안). total은 전체 개수 */
export interface AdminOpsPage<T> { content: T[]; page: number; size: number; total: number }

/** 고객 연락처는 가려서 온다 */
export interface AdminOpsInquiry {
  id: number; receiverMemberId: number; receiverName: string | null;
  senderName: string; senderEmail: string | null;
  shootType: string | null; shootDate: string | null; budget: string | null;
  message: string; isRead: boolean; createdAt: LocalDateTime | null;
}

export interface AdminOpsBooking {
  id: number; memberId: number; photographerName: string | null;
  clientName: string; clientPhone: string | null; clientEmail: string | null;
  shootDate: string | null; shootTime: string | null; shootType: string | null;
  status: string | null; createdAt: LocalDateTime | null;
}

export interface AdminOpsGathering {
  id: number; title: string; category: string | null; location: string; status: string;
  startDateTime: LocalDateTime | null; maxParticipants: number; participantCount: number;
  createdBy: number; creatorName: string | null; createdAt: LocalDateTime | null;
}

export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';

/** 신고 목록 항목(래퍼 없음, Spring Page 안) */
export interface AdminReport {
  id: number;
  photo: { id: number; title: string | null; thumbnailUrl: string | null };
  reason: string;
  detail: string | null;
  evidenceUrl: string | null;
  reporterName: string;
  reporterEmail: string;
  reportedAt: LocalDateTime | null;
  status: string;
  resolutionNote: string | null;
  /** 댓글 신고일 때만 */
  commentId: number | null;
  commentContent: string | null;
  commentAuthorName: string | null;
}

/** 처리 — status는 RESOLVED 또는 DISMISSED만(아니면 400) */
export interface AdminReportUpdate { status: 'RESOLVED' | 'DISMISSED'; resolutionNote?: string | null }
