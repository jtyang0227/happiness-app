import { apiCall } from '../api/typedApi';
import type { MyGalleryRequest } from '@happiness/api-contract';

/** 픽셀 전시장 — getPublic만 공개(공개한 전시장만), 나머지는 내 전시장. 래퍼 없음 */
export const galleryApi = {
  getPublic: (profileName: string) => apiCall('GET /portfolio/{profileName}/gallery', { params: { profileName } }),
  getMine:   () => apiCall('GET /gallery/mine'),
  /** 보낸 칸만 바뀐다 — layout/avatar null이면 비우기 */
  saveMine:  (body: MyGalleryRequest) => apiCall('PUT /gallery/mine', { body }),
};
