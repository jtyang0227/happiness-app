import apiClient from '../api/apiClient';
import { apiCall } from '../api/typedApi';
import type {
  DiscoverQuery, InquiryRequest, LoginRequest, PasswordChangeRequest, ReportRequest, ReportStatus, SignUpRequest, PhotoRequest, PortfolioTemplateRequest, ProfileUpdateRequest, SeriesRequest,
} from '@happiness/api-contract';

type Id = number | string;

export const photoApi = {
  getAll: ({ sortBy = 'createdAt', order = 'desc' }: { sortBy?: string; order?: string } = {}) =>
    apiCall('GET /photos', { query: { sortBy, order } }),
  getOne: (id: Id)                    => apiCall('GET /photos/{id}', { params: { id } }),
  create: (data: PhotoRequest)          => apiCall('POST /photos', { body: data }),
  update: (id: Id, data: PhotoRequest)  => apiCall('PUT /photos/{id}', { params: { id }, body: data }),
  remove: (id: Id)                    => apiCall('DELETE /photos/{id}', { params: { id } }),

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
  getGenreStats: (memberId?: number) =>
    apiCall('GET /photos/genres/stats', { query: memberId ? { memberId } : {} }),

  /** 특정 멤버의 사진 목록 */
  getByMember: (memberId, { sortBy = 'createdAt', order = 'desc' }: { sortBy?: string; order?: string } = {}) =>
    apiCall('GET /photos', { query: { memberId, sortBy, order } }),

  uploadFile: (formData) =>
    apiClient.post('/photos/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),

  likePhoto:   (id: Id, memberId: number) => apiCall('POST /photos/{photoId}/likes', { params: { photoId: id }, query: { memberId } }),
  unlikePhoto: (id: Id, memberId: number) => apiCall('DELETE /photos/{photoId}/likes', { params: { photoId: id }, query: { memberId } }),
  savePhoto:   (id: Id, memberId: number) => apiCall('POST /photos/{photoId}/saves', { params: { photoId: id }, query: { memberId } }),
  unsavePhoto: (id: Id, memberId: number) => apiCall('DELETE /photos/{photoId}/saves', { params: { photoId: id }, query: { memberId } }),
  getSaved:    (memberId: Id)             => apiCall('GET /photos/saves/{memberId}', { params: { memberId } }),

  reorder: (orders: { id: number; displayOrder: number }[]) =>
    apiCall('PUT /photos/reorder', { body: orders }),

  getSuggestions: (q: string) =>
    apiCall('GET /photos/suggestions', { query: { q } }),

  /** 비슷한 사진 (공개) — 장르·색 분위기·대표색 메타데이터 점수, 같은 작가 최대 4장 */
  getSimilar: (id: Id, size = 12) =>
    apiCall('GET /photos/{id}/similar', { params: { id }, query: { size } }),

  /** tags: 콤마 구분 태그 이름 문자열 */
  searchByTags: (tags, { sortBy = 'createdAt', order = 'desc' }: { sortBy?: string; order?: string } = {}) =>
    apiCall('GET /photos', { query: { tags, sortBy, order } }),

  /** 팔로우한 유저들의 피드 */
  getFeed: (memberId: number, { page = 0, size = 20 }: { page?: number; size?: number } = {}) =>
    apiCall('GET /feed', { query: { memberId, page, size } }),

  /** AI 자동 태그 추천 */
  autoTag: (photoId: Id) =>
    apiCall('POST /photos/{id}/auto-tags', { params: { id: photoId } }),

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

  getUnreadCount: (memberId: number) =>
    apiCall('GET /inquiry/inbox/unread-count', { query: { memberId } }),

  markRead: (id: number | string) =>
    apiCall('PUT /inquiry/{id}/read', { params: { id } }),

  remove: (id: number | string) =>
    apiCall('DELETE /inquiry/{id}', { params: { id } }),
};

export const seriesApi = {
  getByMember: (memberId: number) =>
    apiCall('GET /series', { query: { memberId } }),

  getOne: (id: number | string) =>
    apiCall('GET /series/{id}', { params: { id } }),

  /** 내 작업(초안 포함, 인증) — 작가 본인 관리 화면은 공개 목록(getByMember, 초안 제외) 대신 이걸 쓴다 */
  getMine: () =>
    apiCall('GET /series/mine'),

  /** 작업 탐색 (공개) — { data, page, size, hasNext } */
  discover: (params?: DiscoverQuery) =>
    apiCall('GET /series/discover', { query: params }),

  /** 작업 감상 토글 — { appreciationCount, appreciatedByMe } */
  getAppreciation: (id: number | string) =>
    apiCall('GET /series/{id}/appreciation', { params: { id } }),
  appreciate: (id: number | string) =>
    apiCall('POST /series/{id}/appreciation', { params: { id } }),
  unappreciate: (id: number | string) =>
    apiCall('DELETE /series/{id}/appreciation', { params: { id } }),

  create: (data: SeriesRequest) =>
    apiCall('POST /series', { body: data }),

  update: (id: number | string, data: SeriesRequest) =>
    apiCall('PUT /series/{id}', { params: { id }, body: data }),

  remove: (id: number | string) =>
    apiCall('DELETE /series/{id}', { params: { id } }),

  addPhoto: (seriesId: number | string, photoId: number, displayOrder?: number) =>
    apiCall('POST /series/{id}/photos', { params: { id: seriesId }, body: { photoId, displayOrder } }),

  removePhoto: (seriesId: number | string, photoId: number | string) =>
    apiCall('DELETE /series/{id}/photos/{photoId}', { params: { id: seriesId, photoId } }),
};

export const authApi = {
  login:            (data: LoginRequest)  => apiCall('POST /auth/login', { body: data }),
  signup:           (data: SignUpRequest) => apiCall('POST /auth/signup', { body: data }),
  logout:           (data: { deviceId?: string; allDevices?: boolean }) => apiCall('POST /auth/logout', { body: data }),
  refresh:          (data: { refreshToken: string; deviceId?: string }) => apiCall('POST /auth/refresh', { body: data }),
  updateProfile:    (id: number, data: ProfileUpdateRequest) => apiCall('PUT /auth/member/{id}/profile', { params: { id }, body: data }),
  checkEmail:       (email: string) => apiCall('GET /auth/check-email', { query: { email } }),
  checkProfileName: (name: string)  => apiCall('GET /auth/check-profile-name', { query: { name } }),
  // 아이디·비밀번호 찾기 (PLANNING_account-recovery.md) — 모두 ApiResponse 래퍼({ success, data })
  findEmail:            (name: string, tel: string)          => apiCall('POST /auth/find-email', { body: { name, tel } }),
  requestPasswordReset: (email: string)                      => apiCall('POST /auth/password-reset/request', { body: { email } }),
  verifyResetToken:     (token: string)                      => apiCall('GET /auth/password-reset/verify', { query: { token } }),
  confirmPasswordReset: (token: string, newPassword: string) => apiCall('POST /auth/password-reset/confirm', { body: { token, newPassword } }),
  kakaoLogin:       (code: string)                => apiCall('POST /auth/oauth/kakao', { body: { code } }),
  googleLogin:      (code: string)                => apiCall('POST /auth/oauth/google', { body: { code } }),
  naverLogin:       (code: string, state: string) => apiCall('POST /auth/oauth/naver', { body: { code, state } }),
  getMember:        (id: number)     => apiCall('GET /auth/member/{id}', { params: { id } }),
  getStats:         (id: number)     => apiCall('GET /auth/member/{id}/stats', { params: { id } }),
  changePassword:   (id: number, data: PasswordChangeRequest) => apiCall('PUT /auth/member/{id}/password', { params: { id }, body: data }),
  deleteAccount:    (id: number)     => apiCall('DELETE /auth/member/{id}', { params: { id } }),
  /** 관리자 — 역할 변경 */
  changeRole:       (id: number, role: 'ADMIN' | 'USER') => apiCall('PUT /auth/member/{id}/role', { params: { id }, body: { role } }),

  uploadFile: (formData) =>
    apiClient.post('/photos/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
};

export const portfolioApi = {
  /** 공개 — 포트폴리오(작가·사진·시리즈·통계). 비공개면 403 */
  get: (profileName: string) =>
    apiCall('GET /portfolio/{profileName}', { params: { profileName } }),

  /** 공개 — 포트폴리오 템플릿 설정 조회 */
  getConfig: (profileName: string) =>
    apiCall('GET /portfolio/{profileName}/config', { params: { profileName } }),

  /** 인증 필요 — 포트폴리오 템플릿 저장 */
  updateTemplate: (profileName: string, data: PortfolioTemplateRequest) =>
    apiCall('PUT /portfolio/{profileName}/template', { params: { profileName }, body: data }),
};

/** 신고 관련 API — 래퍼 없는 JSON(packages/api-contract/report.d.ts) */
/** 관리자 — 작업 에디터 추천 올리기·내리기(초안은 400) */
export const curationApi = {
  setFeatured: (id: number, featured: boolean) =>
    apiCall('PUT /admin/series/{id}/featured', { params: { id }, body: { featured } }),
};

export const reportApi = {
  /** 어드민 — 신고 목록 (Spring Page). status 생략 시 전체 */
  list: ({ status, page = 0, size = 20 }: { status?: ReportStatus | 'ALL'; page?: number; size?: number } = {}) =>
    apiCall('GET /admin/reports', { query: { ...(status && status !== 'ALL' ? { status } : {}), page, size } }),

  /** 어드민 — 신고 상태 변경 (RESOLVED / DISMISSED) */
  update: (id: number, body: { status: 'RESOLVED' | 'DISMISSED'; resolutionNote?: string | null }) =>
    apiCall('PUT /admin/reports/{id}', { params: { id }, body }),

  /** 일반 사용자 — 신고 접수 */
  submit: (photoId: number, body: ReportRequest) =>
    apiCall('POST /photos/{photoId}/report', { params: { photoId }, body }),

  /** 일반 사용자 — 내 신고 목록 */
  myReports: () => apiCall('GET /photos/reports/mine'),

  /** 일반 사용자 — 읽지 않은 처리 결과 수 */
  myUnreadCount: () => apiCall('GET /photos/reports/mine/unread-count'),

  /** 일반 사용자 — 처리 결과 확인 처리 */
  markSeen: (id: number) => apiCall('PUT /photos/reports/mine/{id}/seen', { params: { id } }),
};

// Re-export new feature APIs for convenience
export { deliveryApi } from './deliveryApi';
export { analyticsApi } from './analyticsApi';
export { bookingApi } from './bookingApi';
