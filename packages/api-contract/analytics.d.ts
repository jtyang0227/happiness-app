/** 방문자 분석 — 래퍼 없음. track만 공개, 나머지는 본인·관리자(남의 memberId는 403) */

export interface AnalyticsTrackRequest {
  eventType: string;
  targetType?: string | null;
  targetId?: number | null;
  memberId: number;
  visitorToken?: string | null;
}

/** 기간 대비 % 변화(Change). 좋아요·저장은 이전 기간 값이 없어 Prev 0·Change 0 */
export interface KpiSummary {
  portfolioViews: number; portfolioViewsPrev: number; portfolioViewsChange: number;
  photoViews: number; photoViewsPrev: number; photoViewsChange: number;
  totalLikes: number; totalLikesPrev: number; totalLikesChange: number;
  totalSaves: number; totalSavesPrev: number; totalSavesChange: number;
  inquiryCount: number; inquiryCountPrev: number; inquiryCountChange: number;
  period: number;
}

export interface DailyStat { date: string; count: number }

export interface TopPhoto {
  photoId: number;
  title: string;
  thumbnailUrl: string | null;
  count: number;
  metric: string;
  likesCount: number;
  savesCount: number;
  sharesCount: number;
}

export interface TopWork {
  seriesId: number;
  title: string;
  coverImageUrl: string | null;
  views: number;
  inquiries: number;
}

export interface GenreStat { genre: string; count: number }
