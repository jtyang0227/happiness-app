import { apiCall } from '../api/typedApi';
import { shareInflight } from '../utils/inflight';
import type { GatheringPostRequest, GatheringRequest, GatheringStoryRequest, PhotoConsentRequest, PlacePollRequest } from '@happiness/api-contract';

export const gatheringApi = {
  // Public — list with pagination (Spring Page object)
  list: (params: { status?: string; page?: number; size?: number } = {}) =>
    apiCall('GET /gatherings', { query: params }),

  // 장소 투표 (ANALYSIS_chulsa P1) — 조회 공개, 후보 설정(만든 사람)·투표(참여 신청자)는 인증. 래퍼 없는 JSON
  getPlacePoll: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/place-poll', { params: { gatheringId: id } }),
  setPlacePoll: (id: number | string, options: PlacePollRequest['options']) =>
    apiCall('PUT /gatherings/{gatheringId}/place-poll', { params: { gatheringId: id }, body: { options } }),
  votePlace: (id: number | string, optionId: number) =>
    apiCall('POST /gatherings/{gatheringId}/place-poll/vote', { params: { gatheringId: id }, body: { optionId } }),

  // 공연·전시 모임 예매 도우미 (PLANNING_gathering-performance-ticket.md) — 조회 공개, 메모는 참여·대기자·만든 사람
  getTicket: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/ticket', { params: { gatheringId: id } }),
  /** 예매처 시계와 우리 서버 시계 차이(허용 목록 예매처만, 실패 시 available false) */
  getVendorTime: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/ticket/vendor-time', { params: { gatheringId: id } }),
  saveSeatPlan: (id: number | string, body: import('@happiness/api-contract').SeatPlanRequest) =>
    apiCall('PUT /gatherings/{gatheringId}/seat-plan', { params: { gatheringId: id }, body }),

  // 모임 속 도우미 해피 (PLANNING_gathering-helper.md) — 로그인 필요
  /** 더 모으기 미리보기 — 모임장만. 받는 사람 수·보낼 문구 그대로 */
  getHelperNudge: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/helper/nudge', { params: { gatheringId: id } }),
  /** 더 모으기 보내기 — 모임장이 확인을 누른 뒤에만, 모임당 한 번(409) */
  sendHelperNudge: (id: number | string) =>
    apiCall('POST /gatherings/{gatheringId}/helper/nudge', { params: { gatheringId: id } }),
  /** 해피에게 묻기 — 규칙 먼저, 저장하지 않음, 10분 10번(429) */
  askHelper: (id: number | string, question: string) =>
    apiCall('POST /gatherings/{gatheringId}/helper/ask', { params: { gatheringId: id }, body: { question } }),

  /** 신호 현황 — 이름은 모임장에게만 */
  getHelperSignals: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/helper/signals', { params: { gatheringId: id } }),
  /** 참여자 → 모임장: LATE 조금 늦어요(시작 하루쯤 전~끝) · NEXT 다음에도 갈래요(끝난 뒤). 종류마다 한 번 */
  sendHelperSignal: (id: number | string, kind: 'LATE' | 'NEXT') =>
    apiCall('POST /gatherings/{gatheringId}/helper/signal', { params: { gatheringId: id }, body: { kind } }),

  /** 다음 출사 날짜 투표 — 참여자·모임장만. 후보는 모임장·끝난 모임만, 응답이 생기면 못 바꿈 */
  getDatePoll: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/date-poll', { params: { gatheringId: id } }),
  setDatePoll: (id: number | string, body: import('@happiness/api-contract').DatePollRequest) =>
    apiCall('PUT /gatherings/{gatheringId}/date-poll', { params: { gatheringId: id }, body }),
  voteDate: (id: number | string, optionId: number, availability: 'AVAILABLE' | 'UNAVAILABLE') =>
    apiCall('POST /gatherings/{gatheringId}/date-poll/vote', { params: { gatheringId: id }, body: { optionId, availability } }),
  openFromDatePoll: (id: number | string, optionId: number, gatheringId: number) =>
    apiCall('POST /gatherings/{gatheringId}/date-poll/open', { params: { gatheringId: id }, body: { optionId, gatheringId } }),

  /** 카톡·메일에 붙일 문구 — 규칙 문구, polish=true면 AI가 다듬기(10분 10번) */
  getHelperShare: (id: number | string, body: import('@happiness/api-contract').HelperShareRequest = {}) =>
    apiCall('POST /gatherings/{gatheringId}/helper/share', { params: { gatheringId: id }, body }),

  // 해피 에이전트 — 맡기기 + 진행표 (PLANNING_happy-agent.md) — 로그인 필요, 진행표는 모임장만
  agentPlan: (text: string) => apiCall('POST /gatherings/agent/plan', { body: { text } }),
  agentChat: (text: string) => apiCall('POST /gatherings/agent/chat', { body: { text } }),
  agentStart: (body: import('@happiness/api-contract').AgentStartRequest) => apiCall('POST /gatherings/agent', { body }),
  getAgent: (id: number | string) => apiCall('GET /gatherings/{gatheringId}/agent', { params: { gatheringId: id } }),
  entrustAgent: (id: number | string, body: import('@happiness/api-contract').AgentEntrustRequest) =>
    apiCall('POST /gatherings/{gatheringId}/agent', { params: { gatheringId: id }, body }),
  updateAgent: (id: number | string, body: import('@happiness/api-contract').AgentUpdateRequest) =>
    apiCall('PUT /gatherings/{gatheringId}/agent', { params: { gatheringId: id }, body }),
  confirmAgent: (id: number | string, body: import('@happiness/api-contract').AgentConfirmRequest) =>
    apiCall('POST /gatherings/{gatheringId}/agent/confirm', { params: { gatheringId: id }, body }),

  // Public — single gathering detail
  getDetail: (id: number | string) =>
    apiCall('GET /gatherings/{id}', { params: { id } }),

  // Auth — gatherings I created or participate in
  getMy: () =>
    apiCall('GET /gatherings/my'),

  // Auth — create new gathering
  create: (data: GatheringRequest) =>
    apiCall('POST /gatherings', { body: data }),

  // Auth — update gathering (creator only)
  update: (id: number | string, data: GatheringRequest) =>
    apiCall('PUT /gatherings/{id}', { params: { id }, body: data }),

  // Auth — delete gathering (creator only)
  remove: (id: number | string) =>
    apiCall('DELETE /gatherings/{id}', { params: { id } }),

  // Auth — respond to gathering (PARTICIPATING or NOT_PARTICIPATING)
  respond: (id: number | string, status: 'PARTICIPATING' | 'NOT_PARTICIPATING', reason?: string | null) =>
    apiCall('POST /gatherings/{id}/participation', { params: { id }, body: { status, reason } }),

  // Auth — cancel my participation
  cancelParticipation: (id: number | string) =>
    apiCall('DELETE /gatherings/{id}/participation', { params: { id } }),

  // Auth — creator only — get participant lists
  getParticipants: (id: number | string) =>
    apiCall('GET /gatherings/{id}/participants', { params: { id } }),

  // Auth — creator only — manually close recruitment
  closeRecruitment: (id: number | string) =>
    apiCall('POST /gatherings/{id}/close-recruitment', { params: { id } }),

  // ── Posts ────────────────────────────────────────────────
  // Auth, participant-only, ONGOING only
  // Body: { content?, hashtags?, photos?: [{imageUrl, caption?, sortOrder?}] }
  createPost: (id: number | string, data: GatheringPostRequest) =>
    apiCall('POST /gatherings/{gatheringId}/posts', { params: { gatheringId: id }, body: data }),

  // Public, Spring Page of posts — only works when ONGOING or ENDED (else 400)
  getPosts: (id: number | string, params: { page?: number; size?: number } = {}) =>
    apiCall('GET /gatherings/{gatheringId}/posts', { params: { gatheringId: id }, query: params }),

  // Auth, author only
  deletePost: (postId: number | string) =>
    apiCall('DELETE /gatherings/posts/{postId}', { params: { postId } }),

  // Auth, participant-only — adds like
  likePost: (postId: number | string) =>
    apiCall('POST /gatherings/posts/{postId}/like', { params: { postId } }),

  // Auth, participant-only — removes like
  unlikePost: (postId: number | string) =>
    apiCall('DELETE /gatherings/posts/{postId}/like', { params: { postId } }),

  // Auth, participant-only — adds comment
  addComment: (postId: number | string, content: string) =>
    apiCall('POST /gatherings/posts/{postId}/comments', { params: { postId }, body: { content } }),

  // Public, only when ENDED — flattened photo album
  getAlbum: (id: number | string) =>
    apiCall('GET /gatherings/{gatheringId}/album', { params: { gatheringId: id } }),

  // ── Notifications ────────────────────────────────────────
  // Auth — paginated list of notifications for current user (newest first)
  getNotifications: (params: { page?: number; size?: number } = {}) =>
    apiCall('GET /gatherings/notifications', { query: params }),

  // Auth — unread notification count { count: N }
  getUnreadCount: () =>
    shareInflight('gathering-unread', () => apiCall('GET /gatherings/notifications/unread-count')),

  // Auth — mark single notification as read
  markNotificationRead: (id: number | string) =>
    apiCall('PUT /gatherings/notifications/{id}/read', { params: { id } }),

  // Auth — mark all notifications read for current user
  markAllNotificationsRead: () =>
    apiCall('POST /gatherings/notifications/read-all'),

  // ── SNAPDAY (새 API 전용) ── 출사 시작·종료, AI 추천, 베스트 포토, 스토리, 내 기록
  startOuting: (id: number | string) => apiCall('POST /gatherings/{id}/start', { params: { id } }),
  endOuting: (id: number | string) => apiCall('POST /gatherings/{id}/end', { params: { id } }),
  getAiRecommendations: (id: number | string) => apiCall('GET /gatherings/{id}/ai-recommendations', { params: { id } }),
  requestAiRecommendation: (id: number | string, question?: string) =>
    apiCall('POST /gatherings/{id}/ai-recommendations', { params: { id }, body: { question: question || undefined }, config: { timeout: 45000 } }),
  getBest: (id: number | string) => apiCall('GET /gatherings/{id}/best', { params: { id } }),
  getBestRanking: (params: { year: number; month?: number; size?: number }) =>
    apiCall('GET /gatherings/best/ranking', { query: params }),
  voteBest: (id: number | string, photoId: number) => apiCall('POST /gatherings/{id}/best/{photoId}', { params: { id, photoId } }),
  unvoteBest: (id: number | string, photoId: number) => apiCall('DELETE /gatherings/{id}/best/{photoId}', { params: { id, photoId } }),
  getStories: (id: number | string) => apiCall('GET /gatherings/{id}/stories', { params: { id } }),
  createStory: (id: number | string, body: GatheringStoryRequest) => apiCall('POST /gatherings/{id}/stories', { params: { id }, body }),
  deleteStory: (storyId: number | string) => apiCall('DELETE /gatherings/stories/{storyId}', { params: { storyId } }),
  getMyStories: () => apiCall('GET /gatherings/stories/mine'),
  getMyHistory: () => apiCall('GET /gatherings/my/history'),
  getInstagramCandidates: (id: number | string) => apiCall('GET /gatherings/{id}/instagram-candidates', { params: { id } }),
  logInstagramShare: (id: number | string, body: import('@happiness/api-contract').InstagramShareRequest) =>
    apiCall('POST /gatherings/{id}/instagram-share', { params: { id }, body }),
  // 출사 뒤 사진·태그 정리 — 누가 나왔나·표시 허락
  getPhotoCredits: (id: number | string) => apiCall('GET /gatherings/{id}/photo-credits', { params: { id } }),
  setPhotoPeople: (id: number | string, photoId: number, memberIds: number[]) =>
    apiCall('PUT /gatherings/{id}/photo-credits/photos/{photoId}', { params: { id, photoId }, body: { memberIds } }),
  setPhotoConsent: (id: number | string, photoId: number, consent: PhotoConsentRequest['consent']) =>
    apiCall('PUT /gatherings/{id}/photo-credits/photos/{photoId}/consent', { params: { id, photoId }, body: { consent } }),
};

export default gatheringApi;
