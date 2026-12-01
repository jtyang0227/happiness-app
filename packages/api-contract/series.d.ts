import type { LocalDateTime } from './envelope';
import type { PhotoResponse } from './photo';

/** 함께한 사람 — 값 없는 키는 빠진다. linked는 상세 조회에서만(공개 회원 포트폴리오가 있으면 true) */
export interface SeriesCredit {
  role?: string;
  name?: string;
  profileName?: string;
  linked?: boolean;
}

/**
 * SeriesController — 래퍼 없음. 목록(공개·mine)은 photos=null + previewPhotos(최대 3장),
 * 상세는 photos + 감상·조회 수, 생성·수정 응답은 photos만(감상·조회는 null).
 */
export interface SeriesResponse {
  id: number;
  memberId: number;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  displayOrder: number | null;
  /** 문의 폼과 같은 한글 어휘 7종 */
  shootType: string | null;
  clientLabel: string | null;
  /** 'YYYY.MM' */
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
  credits: SeriesCredit[];
}

/** 생성·수정 — null/생략 = 변경 없음, 빈 문자열 = 비우기, credits [] = 비우기 */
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
  credits?: { role?: string | null; name?: string | null; profileName?: string | null }[] | null;
}

/** 작업 탐색 카드 — 이야기 전문은 없다 */
export interface DiscoverWorkResponse {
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

export interface DiscoverPage<T> {
  data: T[];
  page: number;
  size: number;
  hasNext: boolean;
}

export interface AppreciationResponse {
  appreciationCount: number;
  appreciatedByMe: boolean;
}
