import { apiCall } from './typedApi';
import type { InstagramShareRequest } from '@happiness/api-contract';

export const gatheringApi = {
  /** 공개 모임 목록 (상태 필터 가능) */
  list: (status?: string, page = 0, size = 20) =>
    apiCall('GET /gatherings', { query: { status, page, size } }),

  /** 내가 생성하거나 참여 중인 모임 */
  getMy: () => apiCall('GET /gatherings/my'),

  /** 모임 상세 */
  // 장소 투표 (웹과 같은 API, 래퍼 없는 JSON) — 조회 공개, 투표는 참여 신청자만
  getPlacePoll: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/place-poll', { params: { gatheringId: id } }),
  votePlace: (id: number | string, optionId: number) =>
    apiCall('POST /gatherings/{gatheringId}/place-poll/vote', { params: { gatheringId: id }, body: { optionId } }),

  getDetail: (id: number | string) => apiCall('GET /gatherings/{id}', { params: { id } }),

  /** 참여/미참여 응답
   *  status: "PARTICIPATING" | "NOT_PARTICIPATING"
   *  서버가 정원 초과 시 status를 "WAITING"으로 반환할 수 있음 — 호출부에서 확인 필요
   */
  respond: (id: number | string, status: 'PARTICIPATING' | 'NOT_PARTICIPATING', reason?: string | null) =>
    apiCall('POST /gatherings/{id}/participation', { params: { id }, body: { status, reason } }),

  /** 참여 취소 */
  cancelParticipation: (id: number | string) => apiCall('DELETE /gatherings/{id}/participation', { params: { id } }),

  /** 모임 진행 피드 (ONGOING|ENDED 상태에서만 동작) */
  getFeed: (id: number | string, page = 0, size = 20) =>
    apiCall('GET /gatherings/{gatheringId}/posts', { params: { gatheringId: id }, query: { page, size } }),

  /** 게시물 좋아요 / 취소 (PARTICIPATING + ONGOING|ENDED) */
  likePost: (postId: number | string) => apiCall('POST /gatherings/posts/{postId}/like', { params: { postId } }),
  unlikePost: (postId: number | string) => apiCall('DELETE /gatherings/posts/{postId}/like', { params: { postId } }),

  /** 게시물 댓글 작성 (PARTICIPATING + ONGOING|ENDED) — 생성된 댓글 반환 */
  addComment: (postId: number | string, content: string) =>
    apiCall('POST /gatherings/posts/{postId}/comments', { params: { postId }, body: { content } }),

  /** 모임 종료 앨범 (ENDED 상태에서만 동작) */
  getAlbum: (id: number | string) => apiCall('GET /gatherings/{gatheringId}/album', { params: { gatheringId: id } }),

  /** Instagram Story 공유 대상 참여자 목록 (인증 + PARTICIPATING 전용)
   *  자신은 제외, instagramId 없는 참여자는 제외
   */
  getInstagramCandidates: (id: number | string) =>
    apiCall('GET /gatherings/{id}/instagram-candidates', { params: { id } }),

  /** Instagram 공유 이력 서버 로그 (fire-and-forget) — 실제 완료 여부는 서버가 알 수 없어 "시도"만 기록 */
  shareToInstagram: (id: number | string, data: InstagramShareRequest) =>
    apiCall('POST /gatherings/{id}/instagram-share', { params: { id }, body: data }),

  /** SNAPDAY 베스트 포토(끝난 출사 참여자 1인 3표) · 내 출사 기록 — 새 API 전용 */
  getBest: (id: number | string) => apiCall('GET /gatherings/{id}/best', { params: { id } }),
  voteBest: (id: number | string, photoId: number) => apiCall('POST /gatherings/{id}/best/{photoId}', { params: { id, photoId } }),
  unvoteBest: (id: number | string, photoId: number) => apiCall('DELETE /gatherings/{id}/best/{photoId}', { params: { id, photoId } }),
  getHistory: () => apiCall('GET /gatherings/my/history'),

  /** 모임 속 도우미 해피(웹과 같은 API, 로그인 필요) — 더 모으기는 모임장만·한 번, 묻기는 저장 안 함 */
  getHelperNudge: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/helper/nudge', { params: { gatheringId: id } }),
  sendHelperNudge: (id: number | string) =>
    apiCall('POST /gatherings/{gatheringId}/helper/nudge', { params: { gatheringId: id } }),
  askHelper: (id: number | string, question: string) =>
    apiCall('POST /gatherings/{gatheringId}/helper/ask', { params: { gatheringId: id }, body: { question } }),
  getHelperSignals: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/helper/signals', { params: { gatheringId: id } }),
  sendHelperSignal: (id: number | string, kind: 'LATE' | 'NEXT') =>
    apiCall('POST /gatherings/{gatheringId}/helper/signal', { params: { gatheringId: id }, body: { kind } }),
  /** 카톡·메일에 붙일 문구 — 지금 상황에 맞는 규칙 문구 */
  getHelperShare: (id: number | string, body: import('@happiness/api-contract').HelperShareRequest = {}) =>
    apiCall('POST /gatherings/{gatheringId}/helper/share', { params: { gatheringId: id }, body }),
  // 해피 에이전트 진행표(모임장만) — 맡기기·계획은 웹에서
  getAgent: (id: number | string) => apiCall('GET /gatherings/{gatheringId}/agent', { params: { gatheringId: id } }),
  updateAgent: (id: number | string, body: import('@happiness/api-contract').AgentUpdateRequest) =>
    apiCall('PUT /gatherings/{gatheringId}/agent', { params: { gatheringId: id }, body }),
  confirmAgent: (id: number | string, body: import('@happiness/api-contract').AgentConfirmRequest) =>
    apiCall('POST /gatherings/{gatheringId}/agent/confirm', { params: { gatheringId: id }, body }),

  /** 읽지 않은 모임 알림 수 — {"count": N} */
  getUnreadCount: () =>
    apiCall('GET /gatherings/notifications/unread-count'),
};

export default gatheringApi;
