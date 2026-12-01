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
