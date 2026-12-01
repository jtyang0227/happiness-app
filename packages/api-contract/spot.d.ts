import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** SpotController — 래퍼 없음 */
export interface SpotSummary {
  id: number;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  region: string | null;
  bestTime: string | null;
  photoCount: number;
  previewPhotos: string[];
}

export interface SpotDetail extends SpotSummary {
  tips: string | null;
  createdBy: number;
  createdByName: string | null;
  canEdit: boolean;
  photos: PhotoResponse[];
  updatedAt: LocalDateTime | null;
}

/** 생성·수정 — 수정은 보낸 키만 바뀐다 */
export interface SpotRequest {
  name?: string;
  lat?: number;
  lng?: number;
  address?: string | null;
  region?: string | null;
  bestTime?: string | null;
  tips?: string | null;
}

export interface SpotListQuery {
  minLat?: number;
  maxLat?: number;
  minLng?: number;
  maxLng?: number;
  region?: string;
  q?: string;
  page?: number;
  size?: number;
}

export interface SpotDuplicate {
  id: number;
  name: string;
  region: string | null;
  distanceM: number;
}
