import type { LocalDateTime } from './envelope';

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

// ── 관리 화면(2026-12-16) — 회원 상세·댓글·사람 태그·시스템·접속 기록·공지 ──────────

export interface AdminMemberDetail {
  member: {
    id: number; name: string; email: string; tel: string; profileName: string | null;
    authority: string; status: string; provider: string | null; avatarUrl: string | null;
    location: string | null; bio: string | null; publicProfile: boolean;
    createdAt: LocalDateTime | null; lastLoginAt: LocalDateTime | null;
  };
  counts: {
    photos: number; series: number; inquiries: number; bookings: number; gatheringsCreated: number;
    gatheringsJoined: number; comments: number; reportsAgainst: number; followers: number; following: number;
  };
  photos: { id: number; title: string; imageUrl: string; thumbnailUrl: string | null; createdAt: LocalDateTime | null }[];
  series: { id: number; title: string; draft: boolean; updatedAt: LocalDateTime | null }[];
  inquiries: { id: number; senderName: string; shootType: string | null; isRead: boolean; createdAt: LocalDateTime | null }[];
}

export interface AdminComment {
  id: number; content: string; memberId: number; memberName: string;
  photoId: number; photoTitle: string | null; parentId: number | null; replyCount: number;
  createdAt: LocalDateTime | null;
}

/** 사진에 붙은 사람 태그를 태그된 회원별로 묶은 것 */
export interface AdminPersonTag {
  memberId: number; name: string; currentName: string | null; memberExists: boolean;
  tagCount: number; photoCount: number; lastUsedAt: LocalDateTime | null;
}

export interface AdminSystemStatus {
  commit: string | null; uptimeSeconds: number;
  database: { ok: boolean; latencyMs: number; sizeBytes: number | null };
  redis: { configured: boolean; ok: boolean };
  mailConfigured: boolean; aiConfigured: boolean;
  tables: { members: number; photos: number; series: number; comments: number; gatherings: number; bookings: number; inquiries: number; auditLogs: number };
  last24h: { loginSuccess: number; loginFailure: number; adminActions: number };
  /** 최근 14일, 한국 날짜, 오래된 날부터 */
  daily: { date: string; signups: number; photos: number; gatherings: number; logins: number }[];
}

export type AuditActionType = 'LOGIN_SUCCESS' | 'LOGIN_FAILURE' | 'ADMIN_API';

export interface AdminAuditLog {
  id: number; createdAt: LocalDateTime | null; memberId: number | null; memberName: string | null;
  role: string | null; actionType: string; actionDetail: string | null; ipAddress: string | null; success: boolean;
  /** 관리자가 본 회원(경로가 /api/admin/members/{id}일 때) */
  targetMemberId: number | null; targetMemberName: string | null;
}

export type NoticeKind = 'NOTICE' | 'BANNER' | 'POPUP';

/** 공개 응답 — 시작·끝은 한국 시간 "YYYY-MM-DDTHH:mm" */
export interface Notice {
  id: number; kind: NoticeKind; title: string; body: string | null; linkUrl: string | null;
  startsAt: string | null; endsAt: string | null; updatedAt: LocalDateTime | null;
}

export interface AdminNotice extends Notice { active: boolean; createdBy: number; createdAt: LocalDateTime | null }

export interface NoticeInput {
  kind: NoticeKind; title: string; body?: string | null; linkUrl?: string | null;
  active?: boolean; startsAt?: string | null; endsAt?: string | null;
}
