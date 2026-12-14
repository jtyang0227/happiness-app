/**
 * 포트폴리오 신뢰 신호 — 추천사·언론·수상·전시·촬영 패키지·클라이언트 브랜드·뉴스레터(서버 `showcase/`).
 * 전부 래퍼 없는 JSON. 공개 조회는 `/member/{memberId}`, 쓰기는 로그인 회원 본인 것만.
 * 삭제는 204 — 남의 것·없는 것도 조용히 204(있는지 알려 주지 않는다). 수정은 남의 것·없는 것이면 404.
 */
import type { LocalDateTime } from './envelope';

/** 추천사(고객 후기) */
export interface TestimonialResponse {
  id: number;
  clientName: string;
  clientRole: string | null;
  content: string;
  /** 자유 글자(예: "2025.03") */
  shootDate: string | null;
  featured: boolean;
  displayOrder: number;
  /** 연결한 작업(시리즈) — 작업 노트 페이지에 "이 작업의 고객 후기"로 보인다 */
  seriesId: number | null;
  createdAt: LocalDateTime | null;
}

/** 만들기는 clientName·content 필수. 수정은 보낸 키만 바꾼다. seriesId는 본인 작업만(아니면 400), null·빈 글자면 연결 해제 */
export interface TestimonialRequest {
  clientName?: string;
  clientRole?: string | null;
  content?: string;
  shootDate?: string | null;
  featured?: boolean;
  displayOrder?: number;
  seriesId?: number | string | null;
}

/** 언론 소개 */
export interface PressResponse {
  id: number;
  publication: string;
  title: string | null;
  url: string | null;
  publishedDate: string | null;
  logoUrl: string | null;
  displayOrder: number;
}

/** publication 필수. url은 http(s)만(아니면 400) */
export interface PressRequest {
  publication: string;
  title?: string | null;
  url?: string | null;
  publishedDate?: string | null;
  logoUrl?: string | null;
  displayOrder?: number;
}

export type AchievementType = 'AWARD' | 'EXHIBITION' | 'PUBLICATION';

/** 수상·전시·출판 */
export interface AchievementResponse {
  id: number;
  /** 서버는 아무 글자나 저장한다 — 화면은 모르는 값이면 그대로 보여 준다 */
  type: AchievementType | string;
  title: string;
  organizer: string | null;
  location: string | null;
  /** "2025.05" */
  yearMonth: string | null;
  url: string | null;
  displayOrder: number;
}

/** type·title 필수. url은 http(s)만(아니면 400) */
export interface AchievementRequest {
  type: AchievementType;
  title: string;
  organizer?: string | null;
  location?: string | null;
  yearMonth?: string | null;
  url?: string | null;
  displayOrder?: number;
}

/** `GET /press/member/{memberId}` — 언론은 순서·최신순, 수상은 연월 최신순(연월 없는 것이 먼저) */
export interface PressAndAchievements {
  press: PressResponse[];
  achievements: AchievementResponse[];
}

/** 촬영 패키지 */
export interface PricingResponse {
  id: number;
  name: string;
  price: number | null;
  priceLabel: string | null;
  description: string | null;
  /** JSON 배열 문자열 또는 줄바꿈으로 나눈 글자(화면이 둘 다 읽는다) */
  features: string | null;
  featured: boolean;
  displayOrder: number;
  /** 공개 목록(`/pricing/member/{id}`)에는 true만 나온다 */
  active: boolean;
}

/** 만들기는 name 필수(active 생략 시 true). 수정은 보낸 키만 바꾼다 */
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

/** 클라이언트 브랜드(로고 월) */
export interface BrandResponse {
  id: number;
  name: string;
  logoUrl: string | null;
  displayOrder: number;
}

/** 만들기는 name 필수. 수정은 보낸 키만 바꾼다 */
export interface BrandRequest {
  name?: string;
  logoUrl?: string | null;
  displayOrder?: number;
}

/**
 * 뉴스레터 구독(공개) — 201 subscribed / 200 resubscribed·already_subscribed.
 * 실패는 `{error}`(400 이메일 형식, 429 IP당 분당 5회 초과)
 */
export interface NewsletterSubscribeResult {
  status: 'subscribed' | 'resubscribed' | 'already_subscribed';
}

/** 구독 취소(공개, 메일 링크) — 없는 토큰은 404(본문 없음) */
export interface NewsletterUnsubscribeResult {
  status: 'unsubscribed';
}

/** 내 구독자(작가 본인) — 취소한 사람 제외, 최근 구독순 */
export interface NewsletterSubscribers {
  count: number;
  subscribers: { id: number; email: string; subscribedAt: LocalDateTime | null }[];
}
