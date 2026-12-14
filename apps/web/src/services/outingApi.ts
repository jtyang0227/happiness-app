import { apiCall } from '../api/typedApi';
import type { HolidayRequest, OutingConfirmRequest, OutingPollCreateRequest, OutingPollUpdateRequest, OutingVoteRequest } from '@happiness/api-contract';
import { apiErrorMessage } from '../utils/errorMessage';

type Id = number | string;

/** SNAPDAY 월간 출사 투표·공휴일 (새 API 전용, 래퍼 없는 JSON) */
export const outingApi = {
  listPolls: (year: number) => apiCall('GET /outing/polls', { query: { year } }),
  getPoll: (id: Id) => apiCall('GET /outing/polls/{id}', { params: { id } }),
  createPoll: (body: OutingPollCreateRequest) => apiCall('POST /outing/polls', { body }),
  updatePoll: (id: Id, body: OutingPollUpdateRequest) => apiCall('PUT /outing/polls/{id}', { params: { id }, body }),
  deletePoll: (id: Id) => apiCall('DELETE /outing/polls/{id}', { params: { id } }),
  addOption: (id: Id, date: string) => apiCall('POST /outing/polls/{id}/options', { params: { id }, body: { date } }),
  removeOption: (id: Id, optionId: number) => apiCall('DELETE /outing/polls/{id}/options/{optionId}', { params: { id, optionId } }),
  vote: (id: Id, votes: OutingVoteRequest['votes']) => apiCall('PUT /outing/polls/{id}/votes', { params: { id }, body: { votes } }),
  close: (id: Id) => apiCall('POST /outing/polls/{id}/close', { params: { id } }),
  reopen: (id: Id) => apiCall('POST /outing/polls/{id}/reopen', { params: { id } }),
  remind: (id: Id) => apiCall('POST /outing/polls/{id}/remind', { params: { id } }),
  confirm: (id: Id, body: OutingConfirmRequest) => apiCall('POST /outing/polls/{id}/confirm', { params: { id }, body }),

  listHolidays: (year: number) => apiCall('GET /outing/holidays', { query: { year } }),
  importHolidays: (year: number) => apiCall('POST /outing/holidays/import', { query: { year } }),
  addHoliday: (body: HolidayRequest) => apiCall('POST /outing/holidays', { body }),
  deleteHoliday: (date: string) => apiCall('DELETE /outing/holidays/{date}', { params: { date } }),
};

/** 서버 사유 문구(ApiResponse.message) — 없으면 기본 문구 */
export const errorMessage = (e: any, fallback: string) => apiErrorMessage(e, fallback);

export const isAdminUser = (u: any) => u?.authority === 'WM' || u?.authority === 'SA';

export default outingApi;
