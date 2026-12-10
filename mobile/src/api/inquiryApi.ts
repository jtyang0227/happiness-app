import { apiCall } from './typedApi';

/** 촬영 문의 수신함 — 웹 inquiryApi와 같은 계약(packages/api-contract/routes.d.ts). 수신자 본인만 (서버가 403) */
export const inquiryApi = {
  getInbox: (memberId: number) => apiCall('GET /inquiry/inbox', { query: { memberId } }),
  getUnreadCount: (memberId: number) => apiCall('GET /inquiry/inbox/unread-count', { query: { memberId } }),
  markRead: (id: number) => apiCall('PUT /inquiry/{id}/read', { params: { id } }),
  remove: (id: number) => apiCall('DELETE /inquiry/{id}', { params: { id } }),
};
