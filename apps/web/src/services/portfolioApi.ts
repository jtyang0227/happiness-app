import { apiCall } from '../api/typedApi';
import type {
  AchievementRequest, ClientBrandRequest, PressRequest, PricingRequest, TestimonialRequest,
} from '@happiness/api-contract';

// 포트폴리오 신뢰 신호 — 래퍼 없는 JSON(packages/api-contract/showcase.d.ts). 공개 목록은 /member/{id}

export const testimonialApi = {
  list:   (memberId: number)                       => apiCall('GET /testimonials/member/{memberId}', { params: { memberId } }),
  create: (data: TestimonialRequest)               => apiCall('POST /testimonials', { body: data }),
  update: (id: number, data: TestimonialRequest)   => apiCall('PUT /testimonials/{id}', { params: { id }, body: data }),
  remove: (id: number)                             => apiCall('DELETE /testimonials/{id}', { params: { id } }),
};

export const pressApi = {
  list:              (memberId: number)          => apiCall('GET /press/member/{memberId}', { params: { memberId } }),
  createPress:       (data: PressRequest)        => apiCall('POST /press', { body: data }),
  deletePress:       (id: number)                => apiCall('DELETE /press/{id}', { params: { id } }),
  createAchievement: (data: AchievementRequest)  => apiCall('POST /press/achievements', { body: data }),
  deleteAchievement: (id: number)                => apiCall('DELETE /press/achievements/{id}', { params: { id } }),
};

export const pricingApi = {
  list:   (memberId: number)                  => apiCall('GET /pricing/member/{memberId}', { params: { memberId } }),
  myList: ()                                  => apiCall('GET /pricing/my'),
  create: (data: PricingRequest)              => apiCall('POST /pricing', { body: data }),
  update: (id: number, data: PricingRequest)  => apiCall('PUT /pricing/{id}', { params: { id }, body: data }),
  remove: (id: number)                        => apiCall('DELETE /pricing/{id}', { params: { id } }),
};

export const brandApi = {
  list:   (memberId: number)                      => apiCall('GET /brands/member/{memberId}', { params: { memberId } }),
  create: (data: ClientBrandRequest)              => apiCall('POST /brands', { body: data }),
  update: (id: number, data: ClientBrandRequest)  => apiCall('PUT /brands/{id}', { params: { id }, body: data }),
  remove: (id: number)                            => apiCall('DELETE /brands/{id}', { params: { id } }),
};

export const newsletterApi = {
  /** 공개 — 형식 오류·분당 5회 초과는 err.response.data.error */
  subscribe:     (memberId: number, email: string) => apiCall('POST /newsletter/subscribe/{memberId}', { params: { memberId }, body: { email } }),
  unsubscribe:   (token: string)                   => apiCall('GET /newsletter/unsubscribe/{token}', { params: { token } }),
  mySubscribers: ()                                => apiCall('GET /newsletter/subscribers'),
};
