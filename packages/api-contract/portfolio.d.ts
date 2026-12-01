import type { MemberResponse } from './member';
import type { PhotoResponse } from './photo';
import type { SeriesResponse } from './series';

/** PortfolioController — 공개 포트폴리오(래퍼 없음). 비공개면 403 { status:'private', message } */
export interface PortfolioResponse {
  /** 연락처(email·tel)는 빠진다 */
  member: MemberResponse;
  photos: PhotoResponse[];
  photoCount: number;
  series: SeriesResponse[];
  followerCount: number;
  followingCount: number;
  totalLikes: number;
  acceptingBookings: boolean;
}

export interface PortfolioConfig {
  template: string;
  styleJson: string | null;
  sectionsJson: string | null;
}

/** 템플릿 저장 — styleJson·sectionsJson은 문자열 또는 객체(서버가 검증·정규화) */
export interface PortfolioTemplateRequest {
  template?: string;
  styleJson?: string | object | null;
  sectionsJson?: string | object | null;
}

export interface PortfolioTemplateResponse {
  status: 'success';
  template: string | null;
  sectionsJson: string | null;
  styleJson: string | null;
}
