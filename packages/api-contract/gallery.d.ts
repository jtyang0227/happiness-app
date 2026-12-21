import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** 픽셀 전시장 바닥 색 */
export type GalleryTheme = 'wood' | 'stone' | 'mint' | 'night';
/** 액자가 보는 쪽 — 그 쪽 한 칸이 관람 자리 */
export type GalleryFace = 'up' | 'down' | 'left' | 'right';

export interface GalleryPoint { x: number; y: number }

export interface GalleryFrame extends GalleryPoint {
  face: GalleryFace;
  photoId: number;
}

/** 서버가 정규화한 배치(version 1). 격자 8~32 × 8~24, 벽 300, 액자 40(벽 칸에만), 사진은 내 사진만 */
export interface GalleryLayout {
  version?: 1;
  grid: { w: number; h: number };
  theme?: GalleryTheme;
  walls: GalleryPoint[];
  frames: GalleryFrame[];
  spawn: GalleryPoint;
}

/** 캐릭터 조각 번호 — hair 0~5, hairColor 0~7, skin 0~4, outfit 0~4, outfitColor 0~7 */
export interface GalleryAvatar {
  hair: number;
  hairColor: number;
  skin: number;
  outfit: number;
  outfitColor: number;
}

/** GET/PUT /gallery/mine — 래퍼 없음. photos는 액자에 걸린 내 사진(액자 순서) */
export interface MyGallery {
  layout: GalleryLayout | null;
  avatar: GalleryAvatar | null;
  published: boolean;
  updatedAt: LocalDateTime | null;
  photos: PhotoResponse[];
}

/** PUT /gallery/mine — 보낸 칸만 바뀐다(null = 지우기). 공개는 액자가 1개 이상일 때만 */
export interface MyGalleryRequest {
  layout?: GalleryLayout | null;
  avatar?: GalleryAvatar | null;
  published?: boolean;
}

/** GET /portfolio/{profileName}/gallery — 공개 포트폴리오 + 공개한 전시장만(아니면 404). 연락처 없음 */
export interface PublicGallery {
  owner: { name: string; profileName: string | null; avatarUrl: string | null };
  avatar: GalleryAvatar | null;
  layout: GalleryLayout;
  photos: PhotoResponse[];
  updatedAt: LocalDateTime;
}
