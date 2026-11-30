import { apiCall } from './typedApi';
import type { InstagramShareRequest } from '@happiness/api-contract';

type Id = number | string;

export const gatheringApi = {
  /** 공개 모임 목록 (상태 필터 가능) — Spring Page */
  list: (status?: string, page = 0, size = 20) =>
    apiCall('GET /gatherings', { query: { status, page, size } }),

  /** 내가 생성하거나 참여 중인 모임 */
  getMy: () =>
    apiCall('GET /gatherings/my'),

  // 장소 투표 (웹과 같은 API, 래퍼 없는 JSON) — 조회 공개, 투표는 참여 신청자만
  getPlacePoll: (id: Id) =>
    apiCall('GET /gatherings/{gatheringId}/place-poll', { params: { gatheringId: id } }),
  votePlace: (id: Id, optionId: number | null) =>
    apiCall('POST /gatherings/{gatheringId}/place-poll/vote', { params: { gatheringId: id }, body: { optionId } }),

  /** 모임 상세 */
  getDetail: (id: Id) =>
    apiCall('GET /gatherings/{id}', { params: { id } }),

  /** 참여/미참여 응답 — 정원 초과면 서버가 status "WAITING"으로 돌려줄 수 있음 */
  respond: (id: Id, status: 'PARTICIPATING' | 'NOT_PARTICIPATING', reason?: string | null) =>
    apiCall('POST /gatherings/{id}/participation', { params: { id }, body: { status, reason } }),

  /** 참여 취소 */
  cancelParticipation: (id: Id) =>
    apiCall('DELETE /gatherings/{id}/participation', { params: { id } }),

  /** 모임 진행 피드 (ONGOING|ENDED 상태에서만 동작) — Spring Page */
  getFeed: (id: Id, page = 0, size = 20) =>
    apiCall('GET /gatherings/{gatheringId}/posts', { params: { gatheringId: id }, query: { page, size } }),

  /** 게시물 좋아요 / 취소 (PARTICIPATING + ONGOING|ENDED) */
  likePost: (postId: Id) =>
    apiCall('POST /gatherings/posts/{postId}/like', { params: { postId } }),
  unlikePost: (postId: Id) =>
    apiCall('DELETE /gatherings/posts/{postId}/like', { params: { postId } }),

  /** 게시물 댓글 작성 (PARTICIPATING + ONGOING|ENDED) — 생성된 댓글 반환 */
  addComment: (postId: Id, content: string) =>
    apiCall('POST /gatherings/posts/{postId}/comments', { params: { postId }, body: { content } }),

  /** 모임 종료 앨범 (ENDED 상태에서만 동작) */
  getAlbum: (id: Id) =>
    apiCall('GET /gatherings/{gatheringId}/album', { params: { gatheringId: id } }),

  /** Instagram Story 공유 대상 참여자 목록 (자신·instagramId 없는 참여자 제외) */
  getInstagramCandidates: (id: Id) =>
    apiCall('GET /gatherings/{id}/instagram-candidates', { params: { id } }),

  /** Instagram 공유 시도 기록 (fire-and-forget) */
  shareToInstagram: (id: Id, data: InstagramShareRequest) =>
    apiCall('POST /gatherings/{id}/instagram-share', { params: { id }, body: data }),

  /** 읽지 않은 모임 알림 수 — {"count": N} */
  getUnreadCount: () =>
    apiCall('GET /gatherings/notifications/unread-count'),
};

export default gatheringApi;
