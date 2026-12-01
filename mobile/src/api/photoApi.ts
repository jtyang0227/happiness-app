import { apiCall } from './typedApi';
import type { ApiRoutes, PhotoRequest } from '@happiness/api-contract';

type Id = number | string;
type PhotoQuery = NonNullable<ApiRoutes['GET /photos']['query']>;

export const photoApi = {
  getAll:      (params: PhotoQuery = {}) => apiCall('GET /photos', { query: params }),
  getOne:      (id: Id)          => apiCall('GET /photos/{id}', { params: { id } }),
  /** 비슷한 사진 (공개) — 장르·색 분위기·대표색 메타데이터 점수, 같은 작가 최대 4장 */
  getSimilar:  (id: Id, size = 12) => apiCall('GET /photos/{id}/similar', { params: { id }, query: { size } }),
  getByMember: (memberId: number, params: PhotoQuery = {}) =>
    apiCall('GET /photos', { query: { memberId, ...params } }),
  search:      (params: PhotoQuery = {}) => apiCall('GET /photos', { query: params }),
  create:      (data: PhotoRequest)          => apiCall('POST /photos', { body: data }),
  update:      (id: Id, data: PhotoRequest)  => apiCall('PUT /photos/{id}', { params: { id }, body: data }),
  remove:      (id: Id)                      => apiCall('DELETE /photos/{id}', { params: { id } }),

  /** multipart(file, folder) → { url, status } */
  uploadFile: (formData: FormData) =>
    apiCall('POST /upload/image', { body: formData, config: { headers: { 'Content-Type': 'multipart/form-data' } } }),

  likePhoto:   (id: Id, memberId: number) => apiCall('POST /photos/{photoId}/likes', { params: { photoId: id }, query: { memberId } }),
  unlikePhoto: (id: Id, memberId: number) => apiCall('DELETE /photos/{photoId}/likes', { params: { photoId: id }, query: { memberId } }),
  savePhoto:   (id: Id, memberId: number) => apiCall('POST /photos/{photoId}/saves', { params: { photoId: id }, query: { memberId } }),
  unsavePhoto: (id: Id, memberId: number) => apiCall('DELETE /photos/{photoId}/saves', { params: { photoId: id }, query: { memberId } }),
  getSaved:    (memberId: Id)             => apiCall('GET /photos/saves/{memberId}', { params: { memberId } }),

  getFeed:     (memberId: number, page = 0, size = 20) =>
    apiCall('GET /feed', { query: { memberId, page, size } }),

  getPortfolio: (profileName: string) =>
    apiCall('GET /portfolio/{profileName}', { params: { profileName } }),
};
