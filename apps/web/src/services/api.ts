import apiClient from '../api/apiClient';
import { apiCall } from '../api/typedApi';
import { shareInflight } from '../utils/inflight';
import type { InquiryRequest, PhotoRequest, PhotoSale, PortfolioTemplateRequest, SeriesRequest, AdminReportUpdate, ReportStatus } from '@happiness/api-contract';

export const photoApi = {
  getAll: ({ sortBy = 'createdAt', order = 'desc' }: { sortBy?: string; order?: string } = {}) =>
    apiCall('GET /photos', { query: { sortBy, order } }),
  getOne: (id: number | string) => apiCall('GET /photos/{id}', { params: { id } }),
  create: (data: PhotoRequest) => apiCall('POST /photos', { body: data }),
  update: (id: number | string, data: PhotoRequest) => apiCall('PUT /photos/{id}', { params: { id }, body: data }),
  remove: (id: number | string) => apiCall('DELETE /photos/{id}', { params: { id } }),
  /** 판매 정보(가격·크기·판매 여부) — 주인·관리자만. 다른 사람에게는 열어 둔 전시장에서만 보인다 */
  getSale: (id: number | string) => apiCall('GET /photos/{id}/sale', { params: { id } }),
  saveSale: (id: number | string, body: PhotoSale) => apiCall('PUT /photos/{id}/sale', { params: { id }, body }),

  /** 키워드·무드·멤버·비율·장르 필터 + 정렬. 파라미터 모두 선택적.
   *  page를 넘기면 응답에 { page, size, hasNext }가 붙고 data는 해당 페이지만 담긴다. */
  search: ({ keyword, colorMood, memberId, imageRatio, genre, sortBy = 'createdAt', order = 'desc', page, size }: { keyword?: any; colorMood?: any; memberId?: any; imageRatio?: any; genre?: any; sortBy?: string; order?: string; page?: any; size?: any } = {}) =>
    apiCall('GET /photos', {
      query: {
        ...(keyword    ? { keyword }    : {}),
        ...(colorMood  ? { colorMood }  : {}),
        ...(memberId   ? { memberId }   : {}),
        ...(imageRatio ? { imageRatio } : {}),
        ...(genre      ? { genre }      : {}),
        ...(page != null ? { page, size } : {}),
        sortBy,
        order,
      },
    }),

  /** 장르별 사진 수 통계 */
  getGenreStats: (memberId?) =>
    apiClient.get('/photos/genres/stats', { params: memberId ? { memberId } : {} }).then(r => r.data),

  /** 특정 멤버의 사진 목록 */
  getByMember: (memberId, { sortBy = 'createdAt', order = 'desc' }: { sortBy?: string; order?: string } = {}) =>
    apiCall('GET /photos', { query: { memberId, sortBy, order } }),

  uploadFile: (formData) =>
    apiClient.post('/photos/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),

  likePhoto:   (id: number | string, memberId: number) => apiCall('POST /photos/{id}/likes', { params: { id }, query: { memberId } }),
  unlikePhoto: (id: number | string, memberId: number) => apiCall('DELETE /photos/{id}/likes', { params: { id }, query: { memberId } }),
  savePhoto:   (id: number | string, memberId: number) => apiCall('POST /photos/{id}/saves', { params: { id }, query: { memberId } }),
  unsavePhoto: (id: number | string, memberId: number) => apiCall('DELETE /photos/{id}/saves', { params: { id }, query: { memberId } }),
  getLikes:    (id)           => apiClient.get(`/photos/${id}/likes`).then(r => r.data),
  getSaved:    (memberId)     => apiClient.get(`/photos/saves/${memberId}`).then(r => r.data),

  reorder: (orders) =>
    apiClient.put('/photos/reorder', orders).then(r => r.data),

  getSuggestions: (q) =>
    apiClient.get('/photos/suggestions', { params: { q } }).then(r => r.data),

  /** 비슷한 사진 (공개) — 장르·색 분위기·대표색 메타데이터 점수, 같은 작가 최대 4장 */
  getSimilar: (id: number | string, size = 12) =>
    apiCall('GET /photos/{id}/similar', { params: { id }, query: { size } }),

  /** tags: 콤마 구분 태그 이름 문자열 */
  searchByTags: (tags, { sortBy = 'createdAt', order = 'desc' }: { sortBy?: string; order?: string } = {}) =>
    apiCall('GET /photos', { query: { tags, sortBy, order } }),

  /** 팔로우한 유저들의 피드 */
  getFeed: (memberId, { page = 0, size = 20 }: { page?: number; size?: number } = {}) =>
    apiClient.get('/feed', { params: { memberId, page, size } }).then(r => r.data),

  /** AI 자동 태그 추천 */
  autoTag: (photoId) =>
    apiClient.post(`/photos/${photoId}/auto-tags`).then(r => r.data),

};

export const followApi = {
  follow:      (followerId: number, followingId: number) => apiCall('POST /follows', { query: { followerId, followingId } }),
  unfollow:    (followerId: number, followingId: number) => apiCall('DELETE /follows', { query: { followerId, followingId } }),
  isFollowing: (followerId: number, followingId: number) => apiCall('GET /follows/check', { query: { followerId, followingId } }),
  getCount:    (memberId: number) => apiCall('GET /follows/count', { query: { memberId } }),
  getFollowers:(memberId: number) => apiCall('GET /follows/followers', { query: { memberId } }),
  getFollowing:(memberId: number) => apiCall('GET /follows/following', { query: { memberId } }),
};

export const commentApi = {
  getComments: (photoId: number | string) => apiCall('GET /photos/{photoId}/comments', { params: { photoId } }),
  addComment:  (photoId: number | string, data: { content: string; parentId?: number | null }) =>
    apiCall('POST /photos/{photoId}/comments', { params: { photoId }, body: data }),
  /** 작성자 확인은 서버가 로그인 회원으로 한다 — 두 번째 인자는 예전 호출부 호환용(보내지 않음) */
  deleteComment:(commentId: number | string, _memberId?: unknown) => apiCall('DELETE /comments/{id}', { params: { id: commentId } }),
};

export const inquiryApi = {
  send: (data: InquiryRequest) =>
    apiCall('POST /inquiry', { body: data }),

  getInbox: (memberId: number) =>
    apiCall('GET /inquiry/inbox', { query: { memberId } }),

  // 헤더·업무 탭·허브·홈이 한 화면에서 함께 부른다 — 가는 중이면 한 번만
  getUnreadCount: (memberId: number) =>
    shareInflight(`inquiry-unread:${memberId}`, () => apiCall('GET /inquiry/inbox/unread-count', { query: { memberId } })),

  getReplyDraft: (id: number | string) =>
    apiCall('GET /inquiry/{id}/reply-draft', { params: { id } }),

  markRead: (id: number | string) =>
    apiCall('PUT /inquiry/{id}/read', { params: { id } }),

  remove: (id: number | string) =>
    apiCall('DELETE /inquiry/{id}', { params: { id } }),
};

export const seriesApi = {
  getByMember: (memberId: number) => apiCall('GET /series', { query: { memberId } }),

  getOne: (id: number | string) => apiCall('GET /series/{id}', { params: { id } }),

  /** 내 작업(초안 포함, 인증) — 작가 본인 관리 화면은 공개 목록(getByMember, 초안 제외) 대신 이걸 쓴다 */
  getMine: () => apiCall('GET /series/mine'),

  /** 작업 탐색 (공개) — { data, page, size, hasNext } */
  discover: (params) =>
    apiClient.get('/series/discover', { params }).then(r => r.data),

  /** 작업 감상 토글 — { appreciationCount, appreciatedByMe } */
  getAppreciation: (id: number | string) => apiCall('GET /series/{id}/appreciation', { params: { id } }),
  appreciate: (id: number | string) => apiCall('POST /series/{id}/appreciation', { params: { id } }),
  unappreciate: (id: number | string) => apiCall('DELETE /series/{id}/appreciation', { params: { id } }),

  create: (data: SeriesRequest) => apiCall('POST /series', { body: data }),

  update: (id: number | string, data: SeriesRequest) => apiCall('PUT /series/{id}', { params: { id }, body: data }),

  remove: (id: number | string) => apiCall('DELETE /series/{id}', { params: { id } }),

  addPhoto: (seriesId: number | string, photoId: number, displayOrder?: number) =>
    apiCall('POST /series/{id}/photos', { params: { id: seriesId }, body: { photoId, displayOrder } }),

  removePhoto: (seriesId: number | string, photoId: number | string) =>
    apiCall('DELETE /series/{id}/photos/{photoId}', { params: { id: seriesId, photoId } }),
};

export const authApi = {
  login:            (data)     => apiClient.post('/auth/login',                  data).then(r => r.data),
  signup:           (data)     => apiClient.post('/auth/signup',                 data).then(r => r.data),
  logout:           (data)     => apiClient.post('/auth/logout',                 data).then(r => r.data),
  refresh:          (data)     => apiClient.post('/auth/refresh',                data).then(r => r.data),
  updateProfile:    (id, data) => apiClient.put(`/auth/member/${id}/profile`,    data).then(r => r.data),
  checkEmail:       (email: string) => apiCall('GET /auth/check-email', { query: { email } }),
  checkProfileName: (name: string)  => apiCall('GET /auth/check-profile-name', { query: { name } }),
  // 아이디·비밀번호 찾기 (PLANNING_account-recovery.md) — 모두 ApiResponse 래퍼({ success, data })
  findEmail:            (name, tel)         => apiClient.post('/auth/find-email', { name, tel }).then(r => r.data),
  requestPasswordReset: (email)             => apiClient.post('/auth/password-reset/request', { email }).then(r => r.data),
  verifyResetToken:     (token)             => apiClient.get('/auth/password-reset/verify', { params: { token } }).then(r => r.data),
  confirmPasswordReset: (token, newPassword) => apiClient.post('/auth/password-reset/confirm', { token, newPassword }).then(r => r.data),
  kakaoLogin:       (code)           => apiClient.post('/auth/oauth/kakao',  { code }).then(r => r.data),
  // 잠든 무료 서버가 깨는 30~60초를 기다린다(기본 15초면 코드만 쓰이고 화면은 실패) — 코드는 한 번만 쓸 수 있어 다시 보낼 수 없다
  googleLogin:      (code)           => apiClient.post('/auth/oauth/google', { code }, { timeout: 90000 }).then(r => r.data),
  naverLogin:       (code, state)    => apiClient.post('/auth/oauth/naver',  { code, state }).then(r => r.data),
  getMember:        (id)             => apiClient.get(`/auth/member/${id}`).then(r => r.data),
  getStats:         (id)             => apiClient.get(`/auth/member/${id}/stats`).then(r => r.data),
  changePassword:   (id, data)       => apiClient.put(`/auth/member/${id}/password`, data).then(r => r.data),
  deleteAccount:    (id)             => apiClient.delete(`/auth/member/${id}`).then(r => r.data),

  uploadFile: (formData) =>
    apiClient.post('/photos/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
};

export const portfolioApi = {
  /** 공개 포트폴리오(래퍼 없음) — 비공개 403, 없으면 404 */
  get: (profileName: string) => apiCall('GET /portfolio/{profileName}', { params: { profileName } }),

  /** 공개 — 포트폴리오 템플릿 설정 조회 */
  getConfig: (profileName: string) => apiCall('GET /portfolio/{profileName}/config', { params: { profileName } }),

  /** 인증 필요 — 포트폴리오 템플릿 저장 */
  updateTemplate: (profileName: string, data: PortfolioTemplateRequest) =>
    apiCall('PUT /portfolio/{profileName}/template', { params: { profileName }, body: data }),
};

/** 신고 관련 API */
export const reportApi = {
  /** 어드민 — 신고 목록 (페이징). status 생략 시 전체 */
  list: ({ status, page = 0, size = 20 }: { status?: ReportStatus | 'ALL'; page?: number; size?: number } = {}) =>
    apiCall('GET /admin/reports', { query: { ...(status && status !== 'ALL' ? { status } : {}), page, size } }),

  /** 어드민 — 신고 상태 변경 (RESOLVED / DISMISSED) */
  update: (id: number, body: AdminReportUpdate) =>
    apiCall('PUT /admin/reports/{id}', { params: { id }, body }),

  /** 일반 사용자 — 신고 접수 */
  submit: (photoId, { reason, detail, evidenceUrl }: { reason?: any; detail?: any; evidenceUrl?: any } = {}) =>
    apiClient.post(`/photos/${photoId}/report`, { reason, detail, evidenceUrl }).then(r => r.data),

  /** 일반 사용자 — 내 신고 목록 */
  myReports: () =>
    apiClient.get('/photos/reports/mine').then(r => r.data),

  /** 일반 사용자 — 읽지 않은 처리 결과 수 */
  myUnreadCount: () =>
    apiClient.get('/photos/reports/mine/unread-count').then(r => r.data),

  /** 일반 사용자 — 처리 결과 확인 처리 */
  markSeen: (id) =>
    apiClient.put(`/photos/reports/mine/${id}/seen`).then(r => r.data),
};

// Re-export new feature APIs for convenience
export { deliveryApi } from './deliveryApi';
export { analyticsApi } from './analyticsApi';
export { bookingApi } from './bookingApi';
