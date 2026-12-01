import { apiCall } from './typedApi';

type Id = number | string;

/** 무드보드 — 웹 services/moodboardApi와 같은 엔드포인트(전부 본인 전용 인증) */
export const moodboardApi = {
  list: (photoId?: number) => apiCall('GET /moodboards', { query: photoId ? { photoId } : {} }),
  create: (name: string) => apiCall('POST /moodboards', { body: { name } }),
  addPhoto: (id: Id, photoId: number) => apiCall('POST /moodboards/{id}/photos', { params: { id }, body: { photoId } }),
  removePhoto: (id: Id, photoId: Id) => apiCall('DELETE /moodboards/{id}/photos/{photoId}', { params: { id, photoId } }),
};
