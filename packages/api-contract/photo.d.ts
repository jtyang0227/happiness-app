import type { LocalDateTime } from './envelope';

/** Spring PhotoResponse (`photo.mapper.ts toPhotoResponse`). 카운터는 likesCount·savesCount (likeCount 아님). */
export interface PhotoResponse {
  id: number;
  memberId: number;
  memberName: string | null;
  memberAvatarUrl: string | null;
  memberProfileName: string | null;
  title: string;
  imageUrl: string;
  thumbnailUrl: string | null;
  imageUrl512: string | null;
  imageUrl128: string | null;
  description: string | null;
  imageRatio: string;
  likesCount: number;
  savesCount: number;
  sharesCount: number;
  gridColSpan: number;
  dominantColor: string | null;
  colorMood: string | null;
  colorPalette: string | null;
  displayOrder: number | null;
  tags: string[] | null;
  cameraModel: string | null;
  lensModel: string | null;
  aperture: string | null;
  shutterSpeed: string | null;
  iso: number | null;
  focalLength: string | null;
  genre: string | null;
  subGenres: string[];
  panType: string;
  magazineCaption: string | null;
  imageRight: boolean;
  createdAt: LocalDateTime | null;
  updatedAt: LocalDateTime | null;
  liked: boolean;
  saved: boolean;
}

/** 사진 등록·수정 요청 — 수정은 null/생략 = 변경 없음. memberId는 본인(또는 관리자)만 */
export interface PhotoRequest {
  memberId?: number | null;
  title?: string | null;
  imageUrl?: string | null;
  description?: string | null;
  imageRatio?: string | null;
  gridColSpan?: number | null;
  colorMood?: string | null;
  cameraModel?: string | null;
  lensModel?: string | null;
  aperture?: string | null;
  shutterSpeed?: string | null;
  iso?: number | null;
  focalLength?: string | null;
  genre?: string | null;
  subGenres?: string | null;
  panType?: string | null;
  magazineCaption?: string | null;
  imageRight?: boolean | null;
}

/** PhotoController 쓰기 응답 — `{ message, status }`, 등록·수정·업로드는 data에 사진 */
export interface PhotoMessage<T = never> {
  data?: T;
  message: string;
  status: 'success';
}

export interface GenreCount {
  count: number;
  genre: string | null;
}
