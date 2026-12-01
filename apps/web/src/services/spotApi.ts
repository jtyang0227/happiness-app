import { apiCall } from '../api/typedApi';
import type { SpotListQuery, SpotRequest } from '@happiness/api-contract';

type Id = number | string;

/**
 * 출사 스팟 (ANALYSIS_chulsa-app-public-features.md P0). 응답은 래퍼 없는 JSON(무드보드와 같음).
 * list/get/nearbyDuplicate/getPhotoSpot은 공개, 나머지는 인증.
 */
export const spotApi = {
  /** params: { minLat, maxLat, minLng, maxLng, region, q, page, size } → { data, page, size, hasNext } */
  list:            (params?: SpotListQuery) => apiCall('GET /spots', { query: params }),
  get:             (id: Id)      => apiCall('GET /spots/{id}', { params: { id } }),
  nearbyDuplicate: (name: string | undefined, lat: number, lng: number) => apiCall('GET /spots/nearby-duplicate', { query: { name, lat, lng } }),
  create:          (data: SpotRequest)    => apiCall('POST /spots', { body: data }),
  update:          (id: Id, data: SpotRequest) => apiCall('PUT /spots/{id}', { params: { id }, body: data }),
  remove:          (id: Id)      => apiCall('DELETE /spots/{id}', { params: { id } }),
  /** → { data: spot | null } */
  getPhotoSpot:    (photoId: Id) => apiCall('GET /photos/{photoId}/spot', { params: { photoId } }),
  setPhotoSpot:    (photoId: Id, spotId: number | null) => apiCall('PUT /photos/{photoId}/spot', { params: { photoId }, body: { spotId } }),
};

/** 서버 오류 사유(ApiResponse.message)를 사용자 문구로 */
export function spotErrorMessage(err, fallback = '잠시 후 다시 시도해 주세요.') {
  return err?.response?.data?.message || fallback;
}
