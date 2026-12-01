import type { ApiRoutes, RouteQuery, SeriesRequest } from '@happiness/api-contract';
import { apiCall } from './typedApi';

export const seriesApi = {
  /** 공개 목록(초안 제외) */
  getByMember: (memberId: number) =>
    apiCall('GET /series', { query: { memberId } }),

  getOne: (id: number | string) =>
    apiCall('GET /series/{id}', { params: { id } }),

  /** 내 작업(초안 포함, 인증) — 공개 목록(getByMember)은 초안이 빠진다 */
  getMine: () =>
    apiCall('GET /series/mine'),

  /** 작업 탐색 (공개) — { data, page, size, hasNext } */
  discover: (query: RouteQuery<ApiRoutes, 'GET /series/discover'>) =>
    apiCall('GET /series/discover', { query }),

  create: (data: SeriesRequest & { title: string }) =>
    apiCall('POST /series', { body: data }),

  update: (id: number | string, data: SeriesRequest) =>
    apiCall('PUT /series/{id}', { params: { id }, body: data }),

  remove: (id: number | string) =>
    apiCall('DELETE /series/{id}', { params: { id } }),

  /** photoId는 본문으로 — 예전엔 쿼리로 보내 서버가 늘 400을 냈다 */
  addPhoto: (seriesId: number | string, photoId: number, displayOrder?: number) =>
    apiCall('POST /series/{id}/photos', { params: { id: seriesId }, body: { photoId, displayOrder } }),

  removePhoto: (seriesId: number | string, photoId: number | string) =>
    apiCall('DELETE /series/{id}/photos/{photoId}', { params: { id: seriesId, photoId } }),
};
