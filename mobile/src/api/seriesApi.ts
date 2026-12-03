import apiClient from './apiClient';

export const seriesApi = {
  getByMember: (memberId) =>
    apiClient.get('/series', { params: { memberId } }).then(r => r.data),

  getOne: (id) =>
    apiClient.get(`/series/${id}`).then(r => r.data),

  /** 내 작업(초안 포함, 인증) — 공개 목록(getByMember)은 초안이 빠진다 */
  getMine: () =>
    apiClient.get('/series/mine').then(r => r.data),

  /** 작업 탐색 (공개) — { data, page, size, hasNext } */
  discover: (params) =>
    apiClient.get('/series/discover', { params }).then(r => r.data),

  create: (data) =>
    apiClient.post('/series', data).then(r => r.data),

  update: (id, data) =>
    apiClient.put(`/series/${id}`, data).then(r => r.data),

  remove: (id) =>
    apiClient.delete(`/series/${id}`).then(r => r.data),

  // 서버는 본문 { photoId, displayOrder }만 읽는다(쿼리로 보내면 400)
  addPhoto: (seriesId, photoId, displayOrder?) =>
    apiClient.post(`/series/${seriesId}/photos`, { photoId, displayOrder }).then(r => r.data),

  removePhoto: (seriesId, photoId) =>
    apiClient.delete(`/series/${seriesId}/photos/${photoId}`).then(r => r.data),
};
