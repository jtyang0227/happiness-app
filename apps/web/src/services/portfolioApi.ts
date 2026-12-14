import { apiCall } from '../api/typedApi';
import type { AchievementRequest, BrandRequest, PressRequest, PricingRequest, TestimonialRequest } from '@happiness/api-contract';

/**
 * 포트폴리오 신뢰 신호 — 추천사·언론·수상·촬영 패키지·클라이언트 브랜드·뉴스레터.
 * 전부 래퍼 없음. 공개 조회는 list(memberId), 쓰기는 로그인 회원 본인 것만. 삭제는 204(본문 없음).
 */
type Id = number | string;

export const testimonialApi = {
  list:   (memberId: Id) => apiCall('GET /testimonials/member/{memberId}', { params: { memberId } }),
  create: (data: TestimonialRequest) => apiCall('POST /testimonials', { body: data }),
  update: (id: Id, data: TestimonialRequest) => apiCall('PUT /testimonials/{id}', { params: { id }, body: data }),
  remove: (id: Id) => apiCall('DELETE /testimonials/{id}', { params: { id } }),
};

export const pressApi = {
  /** { press, achievements } */
  list:              (memberId: Id) => apiCall('GET /press/member/{memberId}', { params: { memberId } }),
  createPress:       (data: PressRequest) => apiCall('POST /press', { body: data }),
  deletePress:       (id: Id) => apiCall('DELETE /press/{id}', { params: { id } }),
  createAchievement: (data: AchievementRequest) => apiCall('POST /press/achievements', { body: data }),
  deleteAchievement: (id: Id) => apiCall('DELETE /press/achievements/{id}', { params: { id } }),
};

export const pricingApi = {
  /** 공개 — 켜 둔 패키지만 */
  list:   (memberId: Id) => apiCall('GET /pricing/member/{memberId}', { params: { memberId } }),
  /** 내 패키지 전부(꺼 둔 것 포함) */
  myList: () => apiCall('GET /pricing/my'),
  create: (data: PricingRequest) => apiCall('POST /pricing', { body: data }),
  update: (id: Id, data: PricingRequest) => apiCall('PUT /pricing/{id}', { params: { id }, body: data }),
  remove: (id: Id) => apiCall('DELETE /pricing/{id}', { params: { id } }),
};

export const brandApi = {
  list:   (memberId: Id) => apiCall('GET /brands/member/{memberId}', { params: { memberId } }),
  create: (data: BrandRequest) => apiCall('POST /brands', { body: data }),
  update: (id: Id, data: BrandRequest) => apiCall('PUT /brands/{id}', { params: { id }, body: data }),
  remove: (id: Id) => apiCall('DELETE /brands/{id}', { params: { id } }),
};

export const newsletterApi = {
  /** 공개 — 실패는 `{error}`(400 형식·429 너무 잦음) */
  subscribe:     (memberId: Id, email: string) => apiCall('POST /newsletter/subscribe/{memberId}', { params: { memberId }, body: { email } }),
  unsubscribe:   (token: string) => apiCall('GET /newsletter/unsubscribe/{token}', { params: { token } }),
  mySubscribers: () => apiCall('GET /newsletter/subscribers'),
};
