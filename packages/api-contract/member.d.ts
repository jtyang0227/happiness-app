import type { LocalDateTime } from './envelope';

/** Spring MemberResponse. 본인·관리자 외에는 email·tel이 null, 관리자 목록은 마스킹(us***@test.com). */
export interface MemberResponse {
  id: number;
  email: string | null;
  name: string;
  tel: string | null;
  profileName: string | null;
  instagramId: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  websiteUrl: string | null;
  location: string | null;
  specialties: string | null;
  provider: string | null;
  publicProfile: boolean;
  emailNotifications: boolean;
  portfolioLayout: string | null;
  portfolioCoverPhotoId: number | null;
  status: string;
  authority: string;
  role: 'ADMIN' | 'USER';
  createdAt: LocalDateTime | null;
  updatedAt: LocalDateTime | null;
}

/** GET /auth/check-email, /auth/check-profile-name */
export interface AvailabilityResponse {
  available: boolean;
}
