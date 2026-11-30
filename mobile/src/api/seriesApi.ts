import { apiCall } from './typedApi';
import type { DiscoverQuery, SeriesRequest } from '@happiness/api-contract';

export const seriesApi = {
  getByMember: (memberId: number) =>
    apiCall('GET /series', { query: { memberId } }),

  getOne: (id: number | string) =>
    apiCall('GET /series/{id}', { params: { id } }),

  /** 내 작업(초안 포함, 인증) — 공개 목록(getByMember)은 초안이 빠진다 */
  getMine: () =>
    apiCall('GET /series/mine'),

  /** 작업 탐색 (공개) — { data, page, size, hasNext } */
  discover: (params?: DiscoverQuery) =>
    apiCall('GET /series/discover', { query: params }),

  create: (data: SeriesRequest) =>
    apiCall('POST /series', { body: data }),

  update: (id: number | string, data: SeriesRequest) =>
    apiCall('PUT /series/{id}', { params: { id }, body: data }),

  remove: (id: number | string) =>
    apiCall('DELETE /series/{id}', { params: { id } }),

  /** 서버는 본문의 photoId를 읽는다(예전엔 쿼리로 보내 항상 400이었음 — 호출하는 화면은 아직 없음) */
  addPhoto: (seriesId: number | string, photoId: number) =>
    apiCall('POST /series/{id}/photos', { params: { id: seriesId }, body: { photoId } }),

  removePhoto: (seriesId: number | string, photoId: number | string) =>
    apiCall('DELETE /series/{id}/photos/{photoId}', { params: { id: seriesId, photoId } }),
};
