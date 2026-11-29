import apiClient from '../api/apiClient';
import { apiCall } from '../api/typedApi';

const BASE = '/gatherings';

export const gatheringApi = {
  // Public — list with pagination (Spring Page object)
  list: (params = {}) =>
    apiClient.get(BASE, { params }).then(r => r.data),

  // 장소 투표 (ANALYSIS_chulsa P1) — 조회 공개, 후보 설정(만든 사람)·투표(참여 신청자)는 인증. 래퍼 없는 JSON
  getPlacePoll: (id) =>
    apiClient.get(`${BASE}/${id}/place-poll`).then(r => r.data),
  setPlacePoll: (id, options) =>
    apiClient.put(`${BASE}/${id}/place-poll`, { options }).then(r => r.data),
  votePlace: (id, optionId) =>
    apiClient.post(`${BASE}/${id}/place-poll/vote`, { optionId }).then(r => r.data),

  // Public — single gathering detail
  getDetail: (id) =>
    apiClient.get(`${BASE}/${id}`).then(r => r.data),

  // Auth — gatherings I created or participate in
  getMy: () =>
    apiClient.get(`${BASE}/my`).then(r => r.data),

  // Auth — create new gathering
  create: (data) =>
    apiClient.post(BASE, data).then(r => r.data),

  // Auth — update gathering (creator only)
  update: (id, data) =>
    apiClient.put(`${BASE}/${id}`, data).then(r => r.data),

  // Auth — delete gathering (creator only)
  remove: (id) =>
    apiClient.delete(`${BASE}/${id}`),

  // Auth — respond to gathering (PARTICIPATING or NOT_PARTICIPATING)
  respond: (id, status, reason?) =>
    apiClient.post(`${BASE}/${id}/participation`, { status, reason }).then(r => r.data),

  // Auth — cancel my participation
  cancelParticipation: (id) =>
    apiClient.delete(`${BASE}/${id}/participation`),

  // Auth — creator only — get participant lists
  getParticipants: (id) =>
    apiClient.get(`${BASE}/${id}/participants`).then(r => r.data),

  // Auth — creator only — manually close recruitment
  closeRecruitment: (id) =>
    apiClient.post(`${BASE}/${id}/close-recruitment`).then(r => r.data),

  // ── Posts ────────────────────────────────────────────────
  // Auth, participant-only, ONGOING only
  // Body: { content?, hashtags?, photos?: [{imageUrl, caption?, sortOrder?}] }
  createPost: (id, data) =>
    apiClient.post(`${BASE}/${id}/posts`, data).then(r => r.data),

  // Public, Spring Page of posts — only works when ONGOING or ENDED (else 400)
  getPosts: (id, params = {}) =>
    apiClient.get(`${BASE}/${id}/posts`, { params }).then(r => r.data),

  // Auth, author only
  deletePost: (postId) =>
    apiClient.delete(`${BASE}/posts/${postId}`),

  // Auth, participant-only — adds like
  likePost: (postId) =>
    apiClient.post(`${BASE}/posts/${postId}/like`).then(r => r.data),

  // Auth, participant-only — removes like
  unlikePost: (postId) =>
    apiClient.delete(`${BASE}/posts/${postId}/like`),

  // Auth, participant-only — adds comment
  addComment: (postId, content) =>
    apiClient.post(`${BASE}/posts/${postId}/comments`, { content }).then(r => r.data),

  // Public, only when ENDED — flattened photo album
  getAlbum: (id) =>
    apiClient.get(`${BASE}/${id}/album`).then(r => r.data),

  // ── Notifications ────────────────────────────────────────
  // Auth — paginated list of notifications for current user (newest first)
  getNotifications: (params = {}) =>
    apiClient.get(`${BASE}/notifications`, { params }).then(r => r.data),

  // Auth — unread notification count { count: N }
  getUnreadCount: () =>
    apiCall('GET /gatherings/notifications/unread-count'),

  // Auth — mark single notification as read
  markNotificationRead: (id) =>
    apiClient.put(`${BASE}/notifications/${id}/read`).then(r => r.data),

  // Auth — mark all notifications read for current user
  markAllNotificationsRead: () =>
    apiClient.post(`${BASE}/notifications/read-all`).then(r => r.data),
};

export default gatheringApi;
