import type { MeetCreateRequest, MeetLocationRequest } from '@happiness/api-contract';
import { apiCall } from '../api/typedApi';
import { shareInflight } from '../utils/inflight';

/** 약속(모델·작가 1:1) — 전부 인증, 래퍼 없음. 요청자·수신자 외 403 */
export const meetApi = {
  create: (data: MeetCreateRequest) => apiCall('POST /meets', { body: data }),
  list: () => apiCall('GET /meets'),
  getPendingCount: () => shareInflight('meets-pending', () => apiCall('GET /meets/pending-count')).then(r => r.count),
  getDetail: (id: number | string) => apiCall('GET /meets/{id}', { params: { id } }),
  respond: (id: number | string, action: 'accept' | 'reject') => apiCall('PUT /meets/{id}/respond', { params: { id }, body: { action } }),
  submitAvailability: (id: number | string, dates: string[], times: string[] = []) =>
    apiCall('POST /meets/{id}/availability', { params: { id }, body: { dates, times } }),
  getAvailability: (id: number | string) => apiCall('GET /meets/{id}/availability', { params: { id } }),
  confirmDate: (id: number | string, date: string, time?: string | null) => apiCall('PUT /meets/{id}/confirm', { params: { id }, body: { date, time } }),
  updateLocation: (id: number | string, data: MeetLocationRequest) => apiCall('PUT /meets/{id}/location', { params: { id }, body: data }),
  cancel: (id: number | string) => apiCall('PUT /meets/{id}/cancel', { params: { id } }),
  complete: (id: number | string) => apiCall('PUT /meets/{id}/complete', { params: { id } }),
  getMessages: (id: number) => apiCall('GET /meets/{id}/messages', { params: { id } }),
  sendMessage: (id: number, content: string) => apiCall('POST /meets/{id}/messages', { params: { id }, body: { content } }),
  /** 이름·@프로필명으로 회원 찾기(약속 상대) — 연락처 없음 */
  searchMembers: (q: string, size = 10) => apiCall('GET /auth/members/search', { query: { q, size } }),
};

export default meetApi;
