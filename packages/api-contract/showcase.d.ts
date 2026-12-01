/** 포트폴리오 신뢰 신호 — 래퍼 없음. 공개 GET `/member/{id}`, 쓰기는 로그인 회원 본인 것만. 삭제는 남의 것·없는 것도 조용히 204 */
import type { LocalDateTime } from './envelope';

export interface Testimonial {
  id: number;
  clientName: string;
  clientRole: string | null;
  content: string;
  shootDate: string | null;
  featured: boolean | null;
  displayOrder: number | null;
  /** 작업 노트 페이지에 "이 작업의 고객 후기"로 노출 */
  seriesId: number | null;
  createdAt: LocalDateTime | null;
}
/** 수정은 보낸 키만 바뀐다. seriesId는 본인 작업만(아니면 400) */
export interface TestimonialRequest {
  clientName?: string;
  clientRole?: string | null;
  content?: string;
  shootDate?: string | null;
  featured?: boolean;
  displayOrder?: number;
  seriesId?: number | string | null;
}

export interface PressFeature {
  id: number;
  publication: string;
  title: string | null;
  url: string | null;
  publishedDate: string | null;
  logoUrl: string | null;
  displayOrder: number | null;
}
export interface PressRequest {
  publication: string;
  title?: string | null;
  url?: string | null;
  publishedDate?: string | null;
  logoUrl?: string | null;
  displayOrder?: number;
}
export type AchievementType = 'AWARD' | 'EXHIBITION' | 'PUBLICATION';
export interface Achievement {
  id: number;
  type: AchievementType | string;
  title: string;
  organizer: string | null;
  location: string | null;
  /** "2025.05" */
  yearMonth: string | null;
  url: string | null;
  displayOrder: number | null;
}
export interface AchievementRequest {
  type: AchievementType;
  title: string;
  organizer?: string | null;
  location?: string | null;
  yearMonth?: string | null;
  url?: string | null;
  displayOrder?: number;
}
export interface PressAndAchievements {
  press: PressFeature[];
  achievements: Achievement[];
}

export interface PricingPackage {
  id: number;
  name: string;
  price: number | null;
  priceLabel: string | null;
  description: string | null;
  /** JSON 배열 문자열 */
  features: string | null;
  featured: boolean | null;
  displayOrder: number | null;
  active: boolean | null;
}
export interface PricingRequest {
  name?: string;
  price?: number | null;
  priceLabel?: string | null;
  description?: string | null;
  features?: string | null;
  featured?: boolean;
  displayOrder?: number;
  active?: boolean;
}

export interface ClientBrand {
  id: number;
  name: string;
  logoUrl: string | null;
  displayOrder: number | null;
}
export interface ClientBrandRequest {
  name?: string;
  logoUrl?: string | null;
  displayOrder?: number;
}

/** 구독: 새로 201 subscribed, 다시 200 resubscribed/already_subscribed. 형식 오류 400·분당 5회 초과 429는 `{error}` */
export interface NewsletterSubscribeResponse {
  status: 'subscribed' | 'resubscribed' | 'already_subscribed';
}
export interface NewsletterSubscribers {
  count: number;
  subscribers: { id: number; email: string; subscribedAt: LocalDateTime | null }[];
}
