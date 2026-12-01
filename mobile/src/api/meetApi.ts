import { apiCall } from './typedApi';
import type { MeetCreateRequest, MeetLocationRequest } from '@happiness/api-contract';

// 약속 — 래퍼 없는 JSON(웹 meetApi와 같은 계약). 상태 변경 6개는 204(본문 없음)
export const meetApi = {
  create:              (data: MeetCreateRequest) => apiCall('POST /meets', { body: data }),
  list:                () => apiCall('GET /meets'),
  getPendingCount:      () => apiCall('GET /meets/pending-count').then(r => r.count),
  getDetail:           (id: number | string) => apiCall('GET /meets/{id}', { params: { id } }),
  respond:             (id: number | string, action: 'accept' | 'reject') => apiCall('PUT /meets/{id}/respond', { params: { id }, body: { action } }),
  submitAvailability:  (id: number | string, dates: string[], times?: string[]) => apiCall('POST /meets/{id}/availability', { params: { id }, body: { dates, times } }),
  getAvailability:     (id: number | string) => apiCall('GET /meets/{id}/availability', { params: { id } }),
  confirmDate:         (id: number | string, date: string, time: string) => apiCall('PUT /meets/{id}/confirm', { params: { id }, body: { date, time } }),
  updateLocation:      (id: number | string, data: MeetLocationRequest) => apiCall('PUT /meets/{id}/location', { params: { id }, body: data }),
  cancel:              (id: number | string) => apiCall('PUT /meets/{id}/cancel', { params: { id } }),
  complete:            (id: number | string) => apiCall('PUT /meets/{id}/complete', { params: { id } }),
  getMessages:         (id: number) => apiCall('GET /meets/{id}/messages', { params: { id } }),
  sendMessage:         (id: number, content: string) => apiCall('POST /meets/{id}/messages', { params: { id }, body: { content } }),
  /** 래퍼 없는 배열 */
  searchMembers:       (q: string, size = 10) => apiCall('GET /auth/members/search', { query: { q, size } }),
};

export default meetApi;
