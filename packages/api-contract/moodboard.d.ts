import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** GET /moodboards — 래퍼 없음. photoId를 주면 containsPhoto가 붙는다(담기 선택창) */
export interface MoodboardSummary {
  id: number;
  name: string;
  itemCount: number;
  /** 최근 담은 사진 3장의 썸네일(없으면 원본) 주소 */
  previewPhotos: string[];
  containsPhoto?: boolean;
  updatedAt: LocalDateTime | null;
}

/** POST /moodboards, PUT /moodboards/{id} */
export interface MoodboardName {
  id: number;
  name: string;
}

/** GET /moodboards/{id} — 본인 보드만(남의 보드는 404) */
export interface MoodboardDetail {
  id: number;
  name: string;
  /** null = 비공개 */
  shareToken: string | null;
  photos: PhotoResponse[];
}

/** PUT /moodboards/{id}/share */
export interface MoodboardShare {
  id: number;
  shareToken: string | null;
}

/** POST /moodboards/{id}/photos, DELETE /moodboards/{id}/photos/{photoId} — 멱등 */
export interface MoodboardItemState {
  moodboardId: number;
  photoId: number;
  contains: boolean;
}

/** GET /moodboards/shared/{token} — 공개. 보드 주인 id·이메일은 없다 */
export interface SharedMoodboard {
  name: string;
  ownerName: string | null;
  photos: PhotoResponse[];
}
