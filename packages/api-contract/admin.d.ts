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
