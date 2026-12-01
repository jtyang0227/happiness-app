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

/**
 * `POST /photos/quick` (multipart) — 쉬운 사진 등록. 파트 `file` + 텍스트 파트 `meta`(이 타입의 JSON).
 * 등록자는 로그인 회원(본문의 memberId를 받지 않음). 비운 칸은 서버가 채운다:
 * 제목 → "YYYY.MM.DD 사진", 비율 → 실제 크기에서 가장 가까운 값, 색 분위기·대표색·팔레트 → 분석값.
 */
export interface QuickUploadMeta {
  title?: string | null;
  description?: string | null;
  genre?: string | null;
  colorMood?: string | null;
  imageRatio?: string | null;
}
