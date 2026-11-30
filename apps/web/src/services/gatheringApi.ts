import { apiCall } from '../api/typedApi';
import type { GatheringPostRequest, GatheringRequest, InstagramShareRequest } from '@happiness/api-contract';

type Id = number | string;
type PageQuery = { page?: number; size?: number };

export const gatheringApi = {
  // Public — list with pagination (Spring Page object)
  list: (params: PageQuery & { status?: string } = {}) =>
    apiCall('GET /gatherings', { query: params }),

  // 장소 투표 (ANALYSIS_chulsa P1) — 조회 공개, 후보 설정(만든 사람)·투표(참여 신청자)는 인증. 래퍼 없는 JSON
  getPlacePoll: (id: Id) =>
    apiCall('GET /gatherings/{gatheringId}/place-poll', { params: { gatheringId: id } }),
  setPlacePoll: (id: Id, options: { label?: string | null; spotId?: number | null }[]) =>
    apiCall('PUT /gatherings/{gatheringId}/place-poll', { params: { gatheringId: id }, body: { options } }),
  votePlace: (id: Id, optionId: number | null) =>
    apiCall('POST /gatherings/{gatheringId}/place-poll/vote', { params: { gatheringId: id }, body: { optionId } }),

  // Public — single gathering detail
  getDetail: (id: Id) =>
    apiCall('GET /gatherings/{id}', { params: { id } }),

  // Auth — gatherings I created or participate in
  getMy: () =>
    apiCall('GET /gatherings/my'),

  // Auth — create new gathering
  create: (data: GatheringRequest) =>
    apiCall('POST /gatherings', { body: data }),

  // Auth — update gathering (creator only)
  update: (id: Id, data: GatheringRequest) =>
    apiCall('PUT /gatherings/{id}', { params: { id }, body: data }),

  // Auth — delete gathering (creator only)
  remove: (id: Id) =>
    apiCall('DELETE /gatherings/{id}', { params: { id } }),

  // Auth — respond to gathering (PARTICIPATING or NOT_PARTICIPATING)
  respond: (id: Id, status: 'PARTICIPATING' | 'NOT_PARTICIPATING', reason?: string | null) =>
    apiCall('POST /gatherings/{id}/participation', { params: { id }, body: { status, reason } }),

  // Auth — cancel my participation
  cancelParticipation: (id: Id) =>
    apiCall('DELETE /gatherings/{id}/participation', { params: { id } }),

  // Auth — creator only — get participant lists
  getParticipants: (id: Id) =>
    apiCall('GET /gatherings/{id}/participants', { params: { id } }),

  // Auth — creator only — manually close recruitment
  closeRecruitment: (id: Id) =>
    apiCall('POST /gatherings/{id}/close-recruitment', { params: { id } }),

  // ── Posts ────────────────────────────────────────────────
  // Auth, participant-only, ONGOING only
  createPost: (id: Id, data: GatheringPostRequest) =>
    apiCall('POST /gatherings/{gatheringId}/posts', { params: { gatheringId: id }, body: data }),

  // Public, Spring Page of posts — only works when ONGOING or ENDED (else 400)
  getPosts: (id: Id, params: PageQuery = {}) =>
    apiCall('GET /gatherings/{gatheringId}/posts', { params: { gatheringId: id }, query: params }),

  // Auth, author only
  deletePost: (postId: Id) =>
    apiCall('DELETE /gatherings/posts/{postId}', { params: { postId } }),

  // Auth, participant-only — adds like
  likePost: (postId: Id) =>
    apiCall('POST /gatherings/posts/{postId}/like', { params: { postId } }),

  // Auth, participant-only — removes like
  unlikePost: (postId: Id) =>
    apiCall('DELETE /gatherings/posts/{postId}/like', { params: { postId } }),

  // Auth, participant-only — adds comment
  addComment: (postId: Id, content: string) =>
    apiCall('POST /gatherings/posts/{postId}/comments', { params: { postId }, body: { content } }),

  // Public, only when ENDED — flattened photo album
  getAlbum: (id: Id) =>
    apiCall('GET /gatherings/{gatheringId}/album', { params: { gatheringId: id } }),

  // ── Instagram (참여 확정 회원) ─────────────────────────────
  getInstagramCandidates: (id: Id) =>
    apiCall('GET /gatherings/{id}/instagram-candidates', { params: { id } }),
  shareToInstagram: (id: Id, data: InstagramShareRequest) =>
    apiCall('POST /gatherings/{id}/instagram-share', { params: { id }, body: data }),

  // ── Notifications ────────────────────────────────────────
  // Auth — paginated list of notifications for current user (newest first)
  getNotifications: (params: PageQuery = {}) =>
    apiCall('GET /gatherings/notifications', { query: params }),

  // Auth — unread notification count { count: N }
  getUnreadCount: () =>
    apiCall('GET /gatherings/notifications/unread-count'),

  // Auth — mark single notification as read
  markNotificationRead: (id: Id) =>
    apiCall('PUT /gatherings/notifications/{id}/read', { params: { id } }),

  // Auth — mark all notifications read for current user
  markAllNotificationsRead: () =>
    apiCall('POST /gatherings/notifications/read-all'),
};

export default gatheringApi;
