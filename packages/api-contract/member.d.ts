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

/** PUT /auth/member/{id}/profile — null·생략 = 변경 없음 */
export interface ProfileUpdateRequest {
  name?: string | null;
  tel?: string | null;
  profileName?: string | null;
  instagramId?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  bio?: string | null;
  websiteUrl?: string | null;
  location?: string | null;
  specialties?: string | null;
  publicProfile?: boolean | null;
  emailNotifications?: boolean | null;
  portfolioLayout?: string | null;
  portfolioCoverPhotoId?: number | null;
}

/** GET /auth/member/{id}/stats — 회원이 없어도 0으로 채워 200 */
export interface MemberStats {
  photoCount: number;
  totalLikes: number;
  totalSaves: number;
  totalShares: number;
  inquiryCount: number;
  unreadInquiryCount: number;
}

export interface PasswordChangeRequest {
  currentPassword?: string;
  newPassword: string;
}

/** POST /auth/find-email — 가린 이메일 */
export interface AccountHint {
  maskedEmail: string | null;
  provider: string;
  joinedAt: string | null;
}

export interface PasswordResetVerify {
  valid: true;
  maskedEmail: string | null;
}

/** POST /auth/signup — 이메일은 서버가 소문자·trim. 토큰 없이 MemberResponse만 돌려준다(가입 후 로그인 따로) */
export interface SignUpRequest {
  email: string;
  password: string;
  name: string;
  tel?: string;
  profileName?: string;
  instagramId?: string;
  termsAgreed: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
  deviceId?: string;
}

/** 로그인·재발급·소셜 로그인 공통 */
export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  /** 초 */
  expiresIn: number;
  member: MemberResponse;
}
