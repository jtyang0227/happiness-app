import { apiCall } from './typedApi';
import type { PhotoRequest } from '@happiness/api-contract';
import apiClient from './apiClient';

export const photoApi = {
  getAll:      (params = {}) => apiClient.get('/photos', { params }).then(r => r.data),
  getOne:      (id: number | string) => apiCall('GET /photos/{id}', { params: { id } }),
  /** 비슷한 사진 (공개) — 장르·색 분위기·대표색 메타데이터 점수, 같은 작가 최대 4장 */
  getSimilar:  (id: number | string, size = 12) => apiCall('GET /photos/{id}/similar', { params: { id }, query: { size } }),
  getByMember: (memberId, params = {}) =>
    apiClient.get('/photos', { params: { memberId, ...params } }).then(r => r.data),
  search:      (params = {}) => apiClient.get('/photos', { params }).then(r => r.data),
  create:      (data: PhotoRequest) => apiCall('POST /photos', { body: data }),
  update:      (id: number | string, data: PhotoRequest) => apiCall('PUT /photos/{id}', { params: { id }, body: data }),
  remove:      (id: number | string) => apiCall('DELETE /photos/{id}', { params: { id } }),

  /** 쉬운 사진 등록 — 파트 file + meta(JSON 문자열). 응답 { status, data: 사진 } */
  quickUpload: (formData, onProgress?: (pct: number) => void) =>
    apiClient.post('/photos/quick', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
      onUploadProgress: (e) => { if (onProgress && e.total) onProgress(Math.round((e.loaded * 100) / e.total)); },
    }).then(r => r.data),

  uploadFile: (formData) =>
    apiClient.post('/upload/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),

  likePhoto:   (id: number | string, memberId: number) => apiCall('POST /photos/{id}/likes', { params: { id }, query: { memberId } }),
  unlikePhoto: (id: number | string, memberId: number) => apiCall('DELETE /photos/{id}/likes', { params: { id }, query: { memberId } }),
  savePhoto:   (id: number | string, memberId: number) => apiCall('POST /photos/{id}/saves', { params: { id }, query: { memberId } }),
  unsavePhoto: (id: number | string, memberId: number) => apiCall('DELETE /photos/{id}/saves', { params: { id }, query: { memberId } }),
  getSaved:    (memberId)     => apiClient.get(`/photos/saves/${memberId}`).then(r => r.data),

  getFeed:     (memberId, page = 0, size = 20) =>
    apiClient.get('/feed', { params: { memberId, page, size } }).then(r => r.data),

  getPortfolio: (profileName: string) =>
    apiCall('GET /portfolio/{profileName}', { params: { profileName } }),
};
