import { apiCall } from './typedApi';
import type { ReportReason } from '@happiness/api-contract';

/** 신고·차단 (앱 심사 Apple 1.2 — 사용자 생성 콘텐츠). 응답 래퍼: 신고는 DTO 그대로, 차단은 ApiResponse. */
export const reportApi = {
  reportPhoto:   (photoId: number, reason: ReportReason, detail?: string) =>
    apiCall('POST /photos/{photoId}/report', { params: { photoId }, body: { reason, detail } }),
  reportComment: (commentId: number, reason: ReportReason, detail?: string) =>
    apiCall('POST /comments/{commentId}/report', { params: { commentId }, body: { reason, detail } }),
};

export const blockApi = {
  list:    ()                 => apiCall('GET /blocks').then(r => r.data || []),
  block:   (memberId: number) => apiCall('POST /blocks/{memberId}', { params: { memberId } }),
  unblock: (memberId: number) => apiCall('DELETE /blocks/{memberId}', { params: { memberId } }),
};
