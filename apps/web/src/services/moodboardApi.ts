import { apiCall } from '../api/typedApi';

type Id = number | string;

/** 무드보드 (WORK_QUEUE 5) — getShared(공유 링크 보기)만 공개, 나머지는 본인 전용 인증 API */
export const moodboardApi = {
  /** photoId를 주면 각 보드에 containsPhoto가 붙는다(담기 선택창용) */
  list:        (photoId?: number) => apiCall('GET /moodboards', { query: photoId ? { photoId } : {} }),
  create:      (name: string)     => apiCall('POST /moodboards', { body: { name } }),
  get:         (id: Id)           => apiCall('GET /moodboards/{id}', { params: { id } }),
  rename:      (id: Id, name: string) => apiCall('PUT /moodboards/{id}', { params: { id }, body: { name } }),
  remove:      (id: Id)           => apiCall('DELETE /moodboards/{id}', { params: { id } }),
  addPhoto:    (id: Id, photoId: number) => apiCall('POST /moodboards/{id}/photos', { params: { id }, body: { photoId } }),
  removePhoto: (id: Id, photoId: Id)     => apiCall('DELETE /moodboards/{id}/photos/{photoId}', { params: { id, photoId } }),
  /** enabled=true면 공유 토큰 발급(있으면 유지), false면 삭제 → { id, shareToken } */
  setShare:    (id: Id, enabled: boolean) => apiCall('PUT /moodboards/{id}/share', { params: { id }, body: { enabled } }),
  getShared:   (token: string)    => apiCall('GET /moodboards/shared/{token}', { params: { token } }),
};
