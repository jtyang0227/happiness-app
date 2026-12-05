import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** 함께한 사람. 상세 조회에서만 linked(공개 회원이면 true)가 붙는다. 값 없는 키는 빠진다 */
export interface Credit {
  role?: string | null;
  name?: string | null;
  profileName?: string | null;
  linked?: boolean;
}

/**
 * Spring SeriesResponse — 래퍼 없음. 목록(`GET /series`, `/series/mine`)은 photos = null + previewPhotos(썸네일 최대 3장),
 * 상세는 photos 배열 + previewPhotos = null. appreciationCount·viewCount·appreciatedByMe는 상세에서만 값이 있다.
 */
export interface SeriesResponse {
  id: number;
  memberId: number;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  displayOrder: number | null;
  shootType: string | null;
  clientLabel: string | null;
  shotOn: string | null;
  story: string | null;
  pinned: boolean;
  draft: boolean;
  photoCount: number;
  photos: PhotoResponse[] | null;
  previewPhotos: string[] | null;
  createdAt: LocalDateTime | null;
  updatedAt: LocalDateTime | null;
  appreciationCount: number | null;
  viewCount: number | null;
  appreciatedByMe: boolean | null;
  credits: Credit[];
}

/** 생성·수정 본문. 작업 노트 칸은 null = 변경 없음, '' = 비우기. credits는 null = 변경 없음, [] = 비우기. memberId는 본인/관리자만 */
export interface SeriesRequest {
  memberId?: number | null; title?: string | null; description?: string | null; coverImageUrl?: string | null; displayOrder?: number | null;
  shootType?: string | null; clientLabel?: string | null; shotOn?: string | null; story?: string | null; pinned?: boolean | null;
  draft?: boolean | null; credits?: Credit[] | null;
}

/** 작업 감상 상태 */
export interface AppreciationState {
  appreciationCount: number;
  appreciatedByMe: boolean;
}
