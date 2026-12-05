import { apiCall } from '../api/typedApi';
import type { AnalyticsTopMetric, AnalyticsTrackRequest } from '@happiness/api-contract';

const BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

export const analyticsApi = {
  // Public endpoint — no JWT, silent fail
  track: (data: AnalyticsTrackRequest) => {
    return fetch(`${BASE_URL}/analytics/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).catch(() => {});
  },

  getSummary: (memberId: number, period = 30) =>
    apiCall('GET /analytics/summary', { query: { memberId, period } }),

  getDaily: (memberId: number, period = 30) =>
    apiCall('GET /analytics/daily', { query: { memberId, period } }),

  getTopPhotos: (memberId: number, metric: AnalyticsTopMetric = 'likes', limit = 5) =>
    apiCall('GET /analytics/top-photos', { query: { memberId, metric, limit } }),

  /** 많이 본 작업 + 작업별 문의 수 (작업 노트 P2) */
  getTopWorks: (memberId: number, period = 30, limit = 5) =>
    apiCall('GET /analytics/top-works', { query: { memberId, period, limit } }),

  getGenreDistribution: (memberId: number) =>
    apiCall('GET /analytics/genre-distribution', { query: { memberId } }),
};
