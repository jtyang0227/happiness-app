import { apiCall } from './typedApi';
import type { OutingVoteRequest } from '@happiness/api-contract';

/** SNAPDAY 월간 출사 투표 — 웹 outingApi와 같은 계약(새 API 전용, 래퍼 없는 JSON) */
export const outingApi = {
  listPolls: (year: number) => apiCall('GET /outing/polls', { query: { year } }),
  getPoll: (id: number | string) => apiCall('GET /outing/polls/{id}', { params: { id } }),
  vote: (id: number | string, votes: OutingVoteRequest['votes']) => apiCall('PUT /outing/polls/{id}/votes', { params: { id }, body: { votes } }),
};

export default outingApi;
