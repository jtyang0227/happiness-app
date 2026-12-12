import { apiCall } from './typedApi';

/** 무드보드 — 웹 services/moodboardApi.ts와 같은 계약(전부 본인 전용 인증, 래퍼 없음) */
export const moodboardApi = {
  list: (photoId?: number) => apiCall('GET /moodboards', { query: photoId ? { photoId } : {} }),
  create: (name: string) => apiCall('POST /moodboards', { body: { name } }),
  addPhoto: (id: number, photoId: number) => apiCall('POST /moodboards/{id}/photos', { params: { id }, body: { photoId } }),
  removePhoto: (id: number, photoId: number) => apiCall('DELETE /moodboards/{id}/photos/{photoId}', { params: { id, photoId } }),
};
