import type { MemberResponse } from './member';
import type { PhotoResponse } from './photo';
import type { SeriesResponse } from './series';

/** 공개 포트폴리오(래퍼 없음). 비공개면 403 `{status:'private', message}`, 없으면 404(본문 없음). member는 연락처(email·tel)가 null */
export interface PortfolioResponse {
  member: MemberResponse;
  photos: PhotoResponse[];
  photoCount: number;
  /** 공개 작업(초안 제외), 목록 모양(previewPhotos) */
  series: SeriesResponse[];
  followerCount: number;
  followingCount: number;
  totalLikes: number;
  /** 예약 가용 설정이 있고 켜져 있을 때만 true */
  acceptingBookings: boolean;
  /** 공개한 픽셀 전시장이 있으면 true(/portfolio/{profileName}/gallery) */
  pixelGallery: boolean;
}

export type PortfolioTemplate = 'SCRL' | 'EDITORIAL' | 'FILM' | 'SPLIT' | 'MOSAIC' | 'MAGAZINE' | 'MINIMAL' | 'DARK_ROOM' | 'BLOCKS';

/** 템플릿 설정(공개). styleJson·sectionsJson은 JSON 문자열(직접 구성 블록은 {version, blocks}) */
export interface PortfolioConfig {
  template: PortfolioTemplate | string;
  styleJson: string | null;
  sectionsJson: string | null;
}

/** 템플릿 저장 본문 — 보낸 키만 바꾼다. styleJson·sectionsJson은 문자열 또는 객체(서버가 검증·정규화, 잘못되면 400) */
export interface PortfolioTemplateRequest {
  template?: PortfolioTemplate;
  styleJson?: string | object | null;
  sectionsJson?: string | object | null;
}

export interface PortfolioTemplateResponse {
  status: 'success';
  template: string | null;
  sectionsJson: string | null;
  styleJson: string | null;
}
