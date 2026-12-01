import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** MoodboardController — 전부 래퍼 없음, 공유 보기만 공개 */
export interface MoodboardSummary {
  id: number;
  name: string;
  itemCount: number;
  previewPhotos: string[];
  /** 목록 조회에 photoId를 줬을 때만 */
  containsPhoto?: boolean;
  updatedAt: LocalDateTime | null;
}

export interface MoodboardDetail {
  id: number;
  name: string;
  /** null = 비공개 */
  shareToken: string | null;
  photos: PhotoResponse[];
}

export interface SharedMoodboard {
  name: string;
  ownerName: string | null;
  photos: PhotoResponse[];
}

export interface MoodboardItemResult {
  moodboardId: number;
  photoId: number;
  contains: boolean;
}
