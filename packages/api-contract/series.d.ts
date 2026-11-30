import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** 함께한 사람(크레딧) — 값 없는 키는 빠진다(NON_NULL). `linked`는 상세 조회에서만 */
export interface Credit {
  role?: string | null;
  name?: string | null;
  profileName?: string | null;
  linked?: boolean;
}

/** SeriesController — 시리즈(작업) 응답(래퍼 없음, null 키도 내보냄) */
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
  /** 상세·생성·수정에서만 배열, 목록에서는 null */
  photos: PhotoResponse[] | null;
  /** 목록에서만 배열(최대 3장), 상세에서는 null */
  previewPhotos: string[] | null;
  createdAt: LocalDateTime | null;
  updatedAt: LocalDateTime | null;
  /** 공개 상세에서만 값 */
  appreciationCount: number | null;
  viewCount: number | null;
  appreciatedByMe: boolean | null;
  credits: Credit[];
}

/** 생성·수정 요청 — 수정은 null/생략 = 변경 없음, 빈 문자열 = 비우기 */
export interface SeriesRequest {
  memberId?: number | null;
  title?: string | null;
  description?: string | null;
  coverImageUrl?: string | null;
  displayOrder?: number | null;
  shootType?: string | null;
  clientLabel?: string | null;
  shotOn?: string | null;
  story?: string | null;
  pinned?: boolean | null;
  draft?: boolean | null;
  credits?: Credit[] | null;
}

export interface AppreciationResponse {
  appreciationCount: number;
  appreciatedByMe: boolean;
}

/** GET /series/discover 카드 */
export interface DiscoverWork {
  id: number;
  title: string;
  coverImageUrl: string | null;
  shootType: string | null;
  clientLabel: string | null;
  shotOn: string | null;
  photoCount: number;
  previewPhotos: string[];
  updatedAt: LocalDateTime | null;
  memberId: number;
  memberName: string | null;
  memberProfileName: string | null;
  memberAvatarUrl: string | null;
  memberLocation: string | null;
  acceptingBookings: boolean;
  appreciationCount: number;
  viewCount: number;
  featured: boolean;
}

export interface DiscoverQuery {
  shootType?: string;
  location?: string;
  sort?: 'recent' | 'appreciated' | 'viewed' | string;
  featured?: boolean;
  page?: number;
  size?: number;
}

export interface SlicePage<T> {
  data: T[];
  page: number;
  size: number;
  hasNext: boolean;
}
