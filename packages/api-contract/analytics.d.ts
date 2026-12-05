/** 작가 분석(래퍼 없음, 본인·관리자만 — 남의 memberId는 403). period는 일 수 */
export interface AnalyticsSummary {
  portfolioViews: number; portfolioViewsPrev: number; portfolioViewsChange: number;
  photoViews: number; photoViewsPrev: number; photoViewsChange: number;
  /** 좋아요·저장은 누적값만 — Prev·Change는 늘 0(기간 비교 기록이 없다) */
  totalLikes: number; totalLikesPrev: number; totalLikesChange: number;
  totalSaves: number; totalSavesPrev: number; totalSavesChange: number;
  inquiryCount: number; inquiryCountPrev: number; inquiryCountChange: number;
  period: number;
}

/** 포트폴리오 방문 일별(YYYY-MM-DD, 기록 있는 날만) */
export interface AnalyticsDaily { date: string; count: number }

export type AnalyticsTopMetric = 'views' | 'likes' | 'saves' | 'shares';

export interface AnalyticsTopPhoto {
  photoId: number;
  title: string | null;
  thumbnailUrl: string | null;
  /** metric 기준 수 */
  count: number;
  metric: string;
  likesCount: number | null;
  savesCount: number | null;
  sharesCount: number | null;
}

export interface AnalyticsTopWork {
  seriesId: number;
  title: string;
  coverImageUrl: string | null;
  views: number;
  inquiries: number;
}

export interface AnalyticsGenre { genre: string; count: number }

/** 조회 기록(공개, 응답 본문 없음). memberId는 콘텐츠 주인 — SERIES·PHOTO는 실제 주인일 때만 저장 */
export interface AnalyticsTrackRequest {
  eventType: string;
  targetType?: string | null;
  targetId?: number | null;
  memberId: number;
  visitorToken?: string | null;
}
