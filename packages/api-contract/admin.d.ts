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

/** 어드민 공통 메시지 응답 */
export interface AdminMessage { message: string }

/** GET /admin/members/summary — total·상태별(ACTIVE/SUSPENDED/DELETED…)·new7d·suspensionsEnding3d */
export type AdminMemberSummary = Record<string, number>;

export interface AdminMemberExportRow {
  id: number; name: string; email: string | null; profileName: string | null;
  authority: string; status: string; verified: boolean; createdAt: LocalDateTime | null;
}

export interface AdminActivityEntry {
  id: number; action: string; adminName: string | null; details: string | null; createdAt: LocalDateTime | null;
}

export interface AdminMemberNote {
  id: number; memberId: number; adminId: number | null; adminName: string | null; content: string | null; createdAt: LocalDateTime | null;
}

export interface AdminMemberStatusRequest { status: string; reason?: string | null; suspendDays?: number | null }

export interface AdminPhotoDto {
  id: number; title: string; imageUrl: string | null; thumbnailUrl: string | null; colorMood: string | null;
  likesCount: number; savesCount: number; sharesCount: number; memberId: number; authorName: string;
  categoryCode: string | null; l1Name: string; l2Name: string; displayOrder: number; createdAt: LocalDateTime | null;
}
export interface AdminPhotoQuery {
  memberId?: number | string; colorMood?: string; l1?: string; l2?: string; l3?: string; l4?: string; l5?: string;
  search?: string; sortBy?: string; page?: number; size?: number;
}
export interface AdminCategoryDto { level: number; code: string; nameKo: string; nameEn: string | null; sortOrder: number }

export interface AdminSeriesDto {
  id: number; title: string; coverImageUrl: string | null; memberId: number; authorName: string; photoCount: number;
  likesCount: number; viewCount: number; shootType: string | null; draft: boolean; featured: boolean;
  featuredAt: LocalDateTime | null; createdAt: LocalDateTime | null;
}

export interface AdminPortfolioDto {
  id: number; title: string; subtitle: string | null; coverImageUrl: string | null; memberId: number; authorName: string;
  authorProfile: string | null; categoryCode: string | null; l1Name: string; tags: string | null; status: string; visibility: string;
  viewCount: number; likesCount: number; pinned: boolean; adminNote: string | null; photoCount: number; seriesCount: number;
  reviewedAt: LocalDateTime | null; createdAt: LocalDateTime | null;
}

export interface AdminCommentDto {
  id: number; photoId: number; photoTitle: string | null; photoThumbnailUrl: string | null; memberId: number; memberName: string;
  content: string; parentId: number | null; replyCount: number; createdAt: LocalDateTime | null;
}

export interface AdminInquiryDto {
  id: number; senderId: number | null; receiverId: number | null; senderName: string | null; senderEmail: string | null;
  receiverName: string | null; receiverProfileName: string | null; shootType: string | null; shootDate: string | null; budget: string | null;
  message: string | null; processStatus: string; createdAt: LocalDateTime | null; read: boolean;
}

/** 배너·팝업·공지 — 응답 키는 active·pinned(Lombok isXxx → Jackson xxx). 요청도 같은 키여야 반영된다 */
export interface AdminBannerDto {
  id: number; title: string; imageUrl: string; linkUrl: string | null; displayOrder: number;
  startsAt: LocalDateTime | null; endsAt: LocalDateTime | null; createdAt: LocalDateTime | null; active: boolean;
}
export interface AdminBannerRequest {
  title: string; imageUrl: string; linkUrl?: string | null; active: boolean; startsAt?: LocalDateTime | null; endsAt?: LocalDateTime | null;
}
export interface AdminPopupDto {
  id: number; title: string; content: string; imageUrl: string | null; linkUrl: string | null; targetScreen: string; showOnce: boolean;
  displayOrder: number; startsAt: LocalDateTime | null; endsAt: LocalDateTime | null; createdAt: LocalDateTime | null; updatedAt: LocalDateTime | null; active: boolean;
}
export interface AdminPopupRequest {
  title: string; content: string; imageUrl?: string | null; linkUrl?: string | null; targetScreen?: string; active: boolean; showOnce: boolean;
  startsAt?: LocalDateTime | null; endsAt?: LocalDateTime | null;
}
export interface AdminNoticeDto {
  id: number; type: string; title: string; content: string; status: string; publishedAt: LocalDateTime | null; expiresAt: LocalDateTime | null;
  createdAt: LocalDateTime | null; updatedAt: LocalDateTime | null; pinned: boolean;
}
export interface AdminNoticeRequest { type: string; title: string; content: string; status: string; pinned: boolean; expiresAt?: LocalDateTime | null }

export interface AdminFeaturedItem {
  id: number; photoId: number; photoTitle: string; thumbnailUrl: string | null; authorName: string; likesCount: number;
  displayOrder: number; startsAt: string | null; endsAt: string | null; addedAt: LocalDateTime | null;
}

export interface AdminProfileContentItem {
  id: number; type: string; memberId: number; memberName: string | null; title: string | null; subtitle: string | null; body: string | null;
  linkUrl: string | null; imageUrl: string | null; tags: string[]; createdAt: LocalDateTime | null;
}

/** 정렬 화면 — PUT 본문은 [{ id, displayOrder }] */
export interface AdminReorderItem { id: number; displayOrder: number }
export interface SortPhotoDto { id: number; title: string; thumbnailUrl: string | null; displayOrder: number; memberName: string; createdAt: LocalDateTime | null }
export interface SortSeriesDto { id: number; title: string; coverImageUrl: string | null; displayOrder: number; memberName: string; photoCount: number }
export interface SortSeriesPhotoDto { id: number; photoId: number | null; title: string | null; thumbnailUrl: string | null; displayOrder: number }
export interface SortPortfolioItemDto { id: number; itemType: string; title: string | null; thumbnailUrl: string | null; displayOrder: number | null; featured: boolean | null }

export interface AdminBookingDto {
  id: number; photographerId: number | null; photographerName: string | null; photographerProfileName: string | null;
  clientId: number | null; clientName: string | null; shootType: string | null; shootDate: string | null; shootLocation: string | null;
  budget: string | null; message: string | null; status: string; rejectedReason: string | null; createdAt: LocalDateTime | null;
}

export interface AdminMeetRow {
  id: number; requesterId: number | null; requesterName: string | null; receiverId: number | null; receiverName: string | null;
  status: string | null; confirmedDate: string | null; createdAt: LocalDateTime | null; updatedAt: LocalDateTime | null;
}
export interface AdminDeliveryRow {
  id: number; memberId: number | null; memberName: string | null; title: string | null; clientName: string | null; status: string;
  expiresAt: LocalDateTime | null; expired: boolean; viewed: boolean; approvedAt: LocalDateTime | null; createdAt: LocalDateTime | null;
}
export interface AdminTransactionSummary {
  meetCounts: Record<string, number>; deliveryCounts: Record<string, number>; meetStallDays: number; deliveryExpiryWarnDays: number;
  stalledMeets: AdminMeetRow[]; expiringDeliveries: AdminDeliveryRow[];
}

export interface AdminGatheringDto {
  id: number; title: string; description: string | null; location: string; shootTheme: string | null; thumbnailUrl: string | null; status: string;
  startDateTime: LocalDateTime | null; endDateTime: LocalDateTime | null; recruitmentEndDateTime: LocalDateTime | null;
  maxParticipants: number; participantCount: number; postCount: number; createdBy: number | null; hostName: string | null; createdAt: LocalDateTime | null;
}
export interface AdminGatheringPost {
  id: number; gatheringId: number; memberId: number | null; memberName: string; content: string | null; hashtags: string | null;
  photoUrls: string[]; likeCount: number; commentCount: number; createdAt: LocalDateTime | null;
}

export interface AdminNewsletterSubscriber {
  id: number; memberId: number | null; memberName: string | null; email: string | null; active: boolean;
  subscribedAt: LocalDateTime | null; unsubscribedAt: LocalDateTime | null;
}
export interface AdminNewsletterCounts { active: number; unsubscribed: number; new7d: number; unsubscribed7d: number }
export interface AdminNewsletterExportRow { email: string; memberName: string | null; subscribedAt: LocalDateTime | null }

export interface AdminVerificationDto {
  id: number; memberId: number; memberName: string; memberEmail: string | null; memberProfileName: string | null;
  portfolioUrl: string | null; bio: string | null; status: string; rejectReason: string | null;
  reviewedAt: LocalDateTime | null; createdAt: LocalDateTime | null;
}

export interface AdminReportDto {
  id: number; reporterId: number | null; reporterName: string | null; reporterEmail: string | null; targetType: string; targetId: number;
  reason: string; details: string | null; status: string; processMemo: string | null; processedAt: LocalDateTime | null; createdAt: LocalDateTime | null;
  aiSummary: string | null; aiSeverity: string | null; aiSuggestedAction: string | null; aiAnalyzedAt: LocalDateTime | null;
}
export interface AdminReportProcessRequest { action: string; memo?: string | null }
export interface AdminTriageResult { requested: number; succeeded: number; failed: number }

/** 콘텐츠 정책 — system_configs 키(sort.default, maintenance.enabled 등) → 문자열 값 */
export type AdminContentPolicy = Record<string, string>;

export interface AdminLoginResponse { token: string; memberId: number; email: string; name: string; profileName: string | null; authority: string }

export interface AdminStatsSummary {
  totalMembers: number; totalPhotos: number; todayInquiries: number; unreadInquiries: number;
  todayBookings: number; pendingBookings: number; pendingPortfolios: number;
}
export interface AdminDailyStat { day: string; photos: number; signups: number; inquiries: number }
export interface AdminTopPhoto { id: number; title: string; thumbnailUrl: string | null; authorName: string; likesCount: number; savesCount: number; sharesCount: number }
export interface AdminDistItem { label: string; count: number }
export interface AdminPhotographerStat { memberId: number; name: string; profileName: string | null; photoCount: number; totalLikes: number; totalSaves: number; inquiryCount: number }

export interface AdminSystemStatus {
  mailConfigured: boolean; mailHost: string; mailUsername: string; rateLimitCapacity: string; rateLimitRefillTokens: string; rateLimitRefillSeconds: string;
  dbType: string; activeProfile: string; geminiConfigured: boolean; geminiModel: string;
}
export interface AdminActivityLog {
  id: number; adminId: number | null; adminName: string | null; action: string; targetType: string | null; targetId: number | null;
  details: string | null; createdAt: LocalDateTime | null;
}

export interface AdminPrivacyLogRow {
  id: number; adminId: number | null; adminName: string | null; ipAddress: string | null; action: string; subjectMemberId: number | null;
  subjectCount: number | null; reason: string | null; detail: string | null; accessedAt: LocalDateTime | null; hash: string;
}
export interface AdminPrivacyLogSummary { counts30d: Record<string, number>; lastInspection: AdminPrivacyLogRow | null; retentionYears: number }
export interface AdminPrivacyLogVerify { total: number; valid: boolean; brokenAtId?: number }

export interface AdminSecurityAuditRow {
  id: number; memberId: number | null; memberName: string | null; actionType: string; actionDetail: string | null; ipAddress: string | null;
  role: string | null; success: boolean; errorMessage: string | null; createdAt: LocalDateTime | null;
}
export interface AdminSecurityAuditSummary {
  loginFailures24h: number; loginSuccess24h: number; adminApi7d: number; topFailureIps: Array<{ ip: string; count: number; lastAt: LocalDateTime | null }>;
}
