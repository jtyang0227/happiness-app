/**
 * 경로 표 — 키는 'METHOD /경로'(앱 API는 `/api` 뒤, 어드민 API도 `/api` 뒤). 경로 변수는 `{id}`.
 * 클라이언트는 각 앱의 `api/typedApi.ts`(`apiCall(key, …)`)로 부르고, 서버 쪽은 `apps/api/test/unit/contract-routes.test.ts`가
 * 여기 있는 경로가 Nest에 실제로 있는지 확인한다(없는 경로 호출 방지).
 */
import type { AdminPage, ApiResponse, CountResponse, PhotoEnvelope, PhotoPageEnvelope } from './envelope';
import type {
  AccountHint, AvailabilityResponse, LoginRequest, MemberResponse, MemberStats, PasswordChangeRequest, PasswordResetVerify, ProfileUpdateRequest,
  SignUpRequest, TokenResponse,
} from './member';
import type { GenreCount, PhotoMessage, PhotoRequest, PhotoResponse } from './photo';
import type {
  AvailabilitySettings, BlockedDateResponse, BookingCalendarResponse, BookingCreateRequest, BookingResponse,
  ChecklistUpdateRequest, PaymentUpdateRequest,
} from './booking';
import type { MeetAvailabilityMap, MeetCreateRequest, MeetLocationRequest, MeetMessageResponse, MeetResponse } from './meet';
import type { AdminActivityEntry, AdminActivityLog, AdminDailyStat, AdminDistItem, AdminLoginResponse, AdminPhotographerStat, AdminPrivacyLogRow, AdminPrivacyLogSummary, AdminPrivacyLogVerify, AdminSecurityAuditRow, AdminSecurityAuditSummary, AdminStatsSummary, AdminSystemStatus, AdminTopPhoto, AdminBookingDto, AdminContentPolicy, AdminDeliveryRow, AdminGatheringDto, AdminGatheringPost, AdminMeetRow, AdminNewsletterCounts, AdminNewsletterExportRow, AdminNewsletterSubscriber, AdminReportDto, AdminReportProcessRequest, AdminTransactionSummary, AdminTriageResult, AdminVerificationDto, AdminBannerDto, AdminBannerRequest, AdminFeaturedItem, AdminNoticeDto, AdminNoticeRequest, AdminPopupDto, AdminPopupRequest, AdminProfileContentItem, AdminReorderItem, SortPhotoDto, SortPortfolioItemDto, SortSeriesDto, SortSeriesPhotoDto, AdminCategoryDto, AdminCommentDto, AdminInquiryDto, AdminPhotoDto, AdminPhotoQuery, AdminPortfolioDto, AdminSeriesDto, AdminMemberDto, AdminMemberExportRow, AdminMemberNote, AdminMemberStatusRequest, AdminMemberSummary, AdminMessage } from './admin';
import type { AppreciationResponse, DiscoverQuery, DiscoverWork, SeriesRequest, SeriesResponse, SlicePage } from './series';
import type {
  GatheringAlbumResponse, GatheringNotification, GatheringPostComment, GatheringPostRequest, GatheringPostResponse,
  GatheringRequest, GatheringResponse, InstagramCandidate, InstagramShareRequest, ParticipantResponse, ParticipantsResponse,
  PlacePollResponse, SpringPage,
} from './gathering';
import type { DeliveryActionRequest, DeliveryCreateRequest, DeliveryDetailResponse, DeliverySelection, DeliverySetResponse } from './delivery';
import type { MoodboardDetail, MoodboardItemResult, MoodboardSummary, SharedMoodboard } from './moodboard';
import type { SpotDetail, SpotDuplicate, SpotListQuery, SpotRequest, SpotSummary } from './spot';
import type { PortfolioConfig, PortfolioResponse, PortfolioTemplateRequest, PortfolioTemplateResponse } from './portfolio';
import type {
  Achievement, AchievementRequest, ClientBrand, ClientBrandRequest, NewsletterSubscribeResponse, NewsletterSubscribers,
  PressAndAchievements, PressFeature, PressRequest, PricingPackage, PricingRequest, Testimonial, TestimonialRequest,
} from './showcase';
import type { AdminReportResponse, ReportRequest, ReportResponse, ReportStatus } from './report';
import type { DailyStat, GenreStat, KpiSummary, TopPhoto, TopWork } from './analytics';
import type { AssistantRequest, BlockedMember, CommentResponse, FollowCounts, InquiryRequest, InquiryResponse } from './social';

export interface RouteSpec {
  res: unknown;
  body?: unknown;
  query?: Record<string, unknown>;
}

export interface ApiRoutes {
  // 회원
  'POST /auth/signup': { body: SignUpRequest; res: ApiResponse<MemberResponse> };
  /** 틀린 비밀번호 401, 같은 이메일 5회 실패 후 15분 429 */
  'POST /auth/login': { body: LoginRequest; res: ApiResponse<TokenResponse> };
  'POST /auth/refresh': { body: { refreshToken: string; deviceId?: string }; res: ApiResponse<TokenResponse> };
  'POST /auth/logout': { body: { deviceId?: string; allDevices?: boolean }; res: ApiResponse };
  'POST /auth/oauth/kakao': { body: { code: string }; res: ApiResponse<TokenResponse> };
  'POST /auth/oauth/google': { body: { code: string }; res: ApiResponse<TokenResponse> };
  'POST /auth/oauth/naver': { body: { code: string; state: string }; res: ApiResponse<TokenResponse> };
  'GET /auth/check-email': { query: { email: string }; res: ApiResponse<AvailabilityResponse> };
  'GET /auth/check-profile-name': { query: { name: string }; res: ApiResponse<AvailabilityResponse> };
  'GET /auth/member/{id}': { res: ApiResponse<MemberResponse> };
  'PUT /auth/member/{id}/profile': { body: ProfileUpdateRequest; res: ApiResponse<MemberResponse> };
  'GET /auth/member/{id}/stats': { res: ApiResponse<MemberStats> };
  'PUT /auth/member/{id}/password': { body: PasswordChangeRequest; res: ApiResponse };
  'DELETE /auth/member/{id}': { res: ApiResponse };
  // 아이디·비밀번호 찾기 — 전부 공개. 재설정 요청은 가입 여부와 무관하게 같은 응답
  'POST /auth/find-email': { body: { name: string; tel: string }; res: ApiResponse<{ accounts: AccountHint[] }> };
  'POST /auth/password-reset/request': { body: { email: string }; res: ApiResponse<{ message: string }> };
  'GET /auth/password-reset/verify': { query: { token: string }; res: ApiResponse<PasswordResetVerify> };
  'POST /auth/password-reset/confirm': { body: { token: string; newPassword: string }; res: ApiResponse };
  /** 관리자 전용, 연락처 마스킹. 값은 res.data (배열) — res 자체가 배열이 아니다 */
  'GET /auth/members': { res: ApiResponse<MemberResponse[]> };
  /** 래퍼 없는 배열 */
  'GET /auth/members/search': { query: { q: string; size?: number }; res: MemberResponse[] };

  // 사진 — PhotoController 래퍼 {data,status}
  'GET /photos': {
    query?: { keyword?: string; colorMood?: string; memberId?: number; imageRatio?: string; genre?: string; sortBy?: string; order?: string; tags?: string; page?: number; size?: number };
    res: PhotoPageEnvelope<PhotoResponse[]>;
  };

  // 예약 — 래퍼 없음
  // 사진 — PhotoController `{data,status}` / 쓰기는 `{message,status}`
  'GET /photos/{id}': { res: PhotoEnvelope<PhotoResponse> };
  'GET /photos/{id}/similar': { query?: { size?: number }; res: PhotoEnvelope<PhotoResponse[]> };
  'GET /photos/suggestions': { query: { q: string }; res: PhotoEnvelope<string[]> };
  'GET /photos/saves/{memberId}': { res: PhotoEnvelope<PhotoResponse[]> };
  'GET /photos/genres/stats': { query?: { memberId?: number }; res: PhotoEnvelope<GenreCount[]> };
  'POST /photos': { body: PhotoRequest; res: PhotoMessage<PhotoResponse> };
  'PUT /photos/{id}': { body: PhotoRequest; res: PhotoMessage<PhotoResponse> };
  'DELETE /photos/{id}': { res: PhotoMessage };
  'PUT /photos/reorder': { body: { id: number; displayOrder: number }[]; res: PhotoMessage };
  'POST /photos/{photoId}/likes': { query: { memberId: number }; res: PhotoMessage };
  'DELETE /photos/{photoId}/likes': { query: { memberId: number }; res: PhotoMessage };
  'POST /photos/{photoId}/saves': { query: { memberId: number }; res: PhotoMessage };
  'DELETE /photos/{photoId}/saves': { query: { memberId: number }; res: PhotoMessage };
  'POST /photos/{id}/auto-tags': { res: PhotoEnvelope<string[]> };
  // 팔로우 피드 — ApiResponse
  'GET /feed': { query: { memberId: number; page?: number; size?: number }; res: ApiResponse<PhotoResponse[]> };

  'GET /booking': { query?: { status?: string }; res: BookingResponse[] };
  'POST /booking/{profileName}': { body: BookingCreateRequest; res: BookingResponse };
  'GET /booking/{profileName}/availability': { query?: { year?: number; month?: number }; res: BookingCalendarResponse };
  'PUT /booking/{id}/confirm': { res: BookingResponse };
  'PUT /booking/{id}/reject': { body: { reason?: string | null }; res: BookingResponse };
  'PUT /booking/{id}/cancel': { res: BookingResponse };
  'GET /booking/availability-settings': { res: AvailabilitySettings };
  'PUT /booking/availability-settings': { body: AvailabilitySettings; res: AvailabilitySettings };
  'GET /booking/blocked-dates': { res: BlockedDateResponse[] };
  'POST /booking/blocked-dates': { body: { date: string; reason?: string | null }; res: BlockedDateResponse };
  'DELETE /booking/blocked-dates/{id}': { res: void };
  'PUT /booking/{id}/checklist': { body: ChecklistUpdateRequest; res: BookingResponse };
  'PUT /booking/{id}/payment': { body: PaymentUpdateRequest; res: BookingResponse };

  // 약속 — 래퍼 없음
  'GET /meets/pending-count': { res: CountResponse };
  'POST /meets': { body: MeetCreateRequest; res: MeetResponse };
  'GET /meets': { res: MeetResponse[] };
  'GET /meets/{id}': { res: MeetResponse };
  /** 아래 6개는 204(본문 없음) */
  'PUT /meets/{id}/respond': { body: { action: 'accept' | 'reject' }; res: void };
  'POST /meets/{id}/availability': { body: { dates: string[]; times?: string[] }; res: void };
  'PUT /meets/{id}/confirm': { body: { date: string; time: string }; res: void };
  'PUT /meets/{id}/location': { body: MeetLocationRequest; res: void };
  'PUT /meets/{id}/cancel': { res: void };
  'PUT /meets/{id}/complete': { res: void };
  'GET /meets/{id}/availability': { res: MeetAvailabilityMap };
  'GET /meets/{id}/messages': { res: MeetMessageResponse[] };
  'POST /meets/{id}/messages': { body: { content: string }; res: MeetMessageResponse };

  // 문의 — 래퍼 없음. 접수는 공개
  'POST /inquiry': { body: InquiryRequest; res: { message: string; id: number } };
  'GET /inquiry/inbox': { query: { memberId: number }; res: InquiryResponse[] };
  'GET /inquiry/inbox/unread-count': { query: { memberId: number }; res: CountResponse };
  'PUT /inquiry/{id}/read': { res: { message: string } };
  'DELETE /inquiry/{id}': { res: void };

  // 팔로우 — ApiResponse. followerId는 본인만(아니면 403)
  'POST /follows': { query: { followerId: number; followingId: number }; res: ApiResponse };
  'DELETE /follows': { query: { followerId: number; followingId: number }; res: ApiResponse };
  'GET /follows/check': { query: { followerId: number; followingId: number }; res: ApiResponse<{ following: boolean }> };
  'GET /follows/count': { query: { memberId: number }; res: ApiResponse<FollowCounts> };
  /** 연락처(email·tel)는 null */
  'GET /follows/followers': { query: { memberId: number }; res: ApiResponse<MemberResponse[]> };
  'GET /follows/following': { query: { memberId: number }; res: ApiResponse<MemberResponse[]> };

  // 댓글 — ApiResponse. 읽기는 공개, 작성자는 로그인 회원(요청의 memberId는 무시)
  'GET /photos/{photoId}/comments': { res: ApiResponse<CommentResponse[]> };
  'POST /photos/{photoId}/comments': { body: { content: string; parentId?: number | null }; res: ApiResponse<CommentResponse> };
  'DELETE /comments/{id}': { res: ApiResponse };

  // ── 시리즈(작업) — 래퍼 없음 ──
  'GET /series': { query: { memberId: number }; res: SeriesResponse[] };
  'GET /series/mine': { res: SeriesResponse[] };
  'GET /series/discover': { query?: DiscoverQuery; res: SlicePage<DiscoverWork> };
  'GET /series/{id}': { res: SeriesResponse };
  'GET /series/{id}/appreciation': { res: AppreciationResponse };
  'POST /series/{id}/appreciation': { res: AppreciationResponse };
  'DELETE /series/{id}/appreciation': { res: AppreciationResponse };
  'POST /series': { body: SeriesRequest; res: SeriesResponse };
  'PUT /series/{id}': { body: SeriesRequest; res: SeriesResponse };
  'DELETE /series/{id}': { res: void };
  'POST /series/{id}/photos': { body: { photoId: number; displayOrder?: number }; res: void };
  'DELETE /series/{id}/photos/{photoId}': { res: void };

  // ── 납품 — 래퍼 없음. 토큰 경로는 공개 ──
  'POST /delivery': { body: DeliveryCreateRequest; res: DeliverySetResponse };
  'GET /delivery': { res: DeliverySetResponse[] };
  'GET /delivery/{token}': { res: DeliveryDetailResponse };
  'POST /delivery/{token}': { body: { password?: string | null }; res: DeliveryDetailResponse };
  'PUT /delivery/{token}/view': { res: void };
  'PUT /delivery/{token}/approve': { body: DeliveryActionRequest; res: void };
  'PUT /delivery/{token}/reject': { body: DeliveryActionRequest; res: void };
  'GET /delivery/{id}/selections': { res: DeliverySelection[] };
  'DELETE /delivery/{id}': { res: void };

  // ── 무드보드 — 래퍼 없음, 남의 보드는 404 ──
  'GET /moodboards': { query?: { photoId?: number }; res: MoodboardSummary[] };
  'POST /moodboards': { body: { name: string }; res: { id: number; name: string } };
  'GET /moodboards/shared/{token}': { res: SharedMoodboard };
  'GET /moodboards/{id}': { res: MoodboardDetail };
  'PUT /moodboards/{id}/share': { body: { enabled: boolean }; res: { id: number; shareToken: string | null } };
  'PUT /moodboards/{id}': { body: { name: string }; res: { id: number; name: string } };
  'DELETE /moodboards/{id}': { res: void };
  'POST /moodboards/{id}/photos': { body: { photoId: number }; res: MoodboardItemResult };
  'DELETE /moodboards/{id}/photos/{photoId}': { res: MoodboardItemResult };

  // ── 출사 스팟 — 래퍼 없음. 목록·상세·중복 확인·사진의 스팟은 공개 ──
  'GET /spots': { query?: SpotListQuery; res: SlicePage<SpotSummary> };
  'GET /spots/nearby-duplicate': { query: { name?: string; lat: number; lng: number }; res: SpotDuplicate[] };
  'GET /spots/{id}': { res: SpotDetail };
  'POST /spots': { body: SpotRequest; res: SpotSummary };
  'PUT /spots/{id}': { body: SpotRequest; res: SpotSummary };
  'DELETE /spots/{id}': { res: void };
  'GET /photos/{photoId}/spot': { res: { data: SpotSummary | null } };
  'PUT /photos/{photoId}/spot': { body: { spotId: number | null }; res: { data: SpotSummary | null } };

  // ── 공개 포트폴리오 — 래퍼 없음 ──
  'GET /portfolio/{profileName}': { res: PortfolioResponse };
  'GET /portfolio/{profileName}/config': { res: PortfolioConfig };
  'PUT /portfolio/{profileName}/template': { body: PortfolioTemplateRequest; res: PortfolioTemplateResponse };

  // ── 분석 — 래퍼 없음, 본인·관리자만
  'GET /analytics/summary': { query: { memberId: number; period?: number }; res: KpiSummary };
  'GET /analytics/daily': { query: { memberId: number; period?: number }; res: DailyStat[] };
  'GET /analytics/top-photos': { query: { memberId: number; metric?: 'views' | 'likes' | 'saves' | 'shares' | string; limit?: number }; res: TopPhoto[] };
  'GET /analytics/top-works': { query: { memberId: number; period?: number; limit?: number }; res: TopWork[] };
  'GET /analytics/genre-distribution': { query: { memberId: number }; res: GenreStat[] };

  // ── 포트폴리오 신뢰 신호 — 래퍼 없음, 삭제 204
  'GET /testimonials/member/{memberId}': { res: Testimonial[] };
  'POST /testimonials': { body: TestimonialRequest; res: Testimonial };
  'PUT /testimonials/{id}': { body: TestimonialRequest; res: Testimonial };
  'DELETE /testimonials/{id}': { res: void };
  'GET /press/member/{memberId}': { res: PressAndAchievements };
  'POST /press': { body: PressRequest; res: PressFeature };
  'DELETE /press/{id}': { res: void };
  'POST /press/achievements': { body: AchievementRequest; res: Achievement };
  'DELETE /press/achievements/{id}': { res: void };
  'GET /pricing/member/{memberId}': { res: PricingPackage[] };
  'GET /pricing/my': { res: PricingPackage[] };
  'POST /pricing': { body: PricingRequest; res: PricingPackage };
  'PUT /pricing/{id}': { body: PricingRequest; res: PricingPackage };
  'DELETE /pricing/{id}': { res: void };
  'GET /brands/member/{memberId}': { res: ClientBrand[] };
  'POST /brands': { body: ClientBrandRequest; res: ClientBrand };
  'PUT /brands/{id}': { body: ClientBrandRequest; res: ClientBrand };
  'DELETE /brands/{id}': { res: void };
  'POST /newsletter/subscribe/{memberId}': { body: { email: string }; res: NewsletterSubscribeResponse };
  'GET /newsletter/unsubscribe/{token}': { res: { status: 'unsubscribed' } };
  'GET /newsletter/subscribers': { res: NewsletterSubscribers };

  // ── 신고 — 래퍼 없음
  'POST /photos/{photoId}/report': { body: ReportRequest; res: ReportResponse };
  'POST /comments/{commentId}/report': { body: ReportRequest; res: ReportResponse };
  'GET /photos/reports/mine': { res: ReportResponse[] };
  'GET /photos/reports/mine/unread-count': { res: CountResponse };
  'PUT /photos/reports/mine/{id}/seen': { res: { message: string } };
  /** 관리자(WM/SA) */
  'GET /admin/reports': { query?: { status?: ReportStatus | 'ALL'; page?: number; size?: number }; res: SpringPage<AdminReportResponse> };
  'PUT /admin/reports/{id}': { body: { status: 'RESOLVED' | 'DISMISSED'; resolutionNote?: string | null }; res: AdminReportResponse };
  /** 관리자 — 에디터 추천. 초안 작업은 400 */
  'PUT /admin/series/{id}/featured': { body: { featured: boolean }; res: { id: number; featured: boolean } };
  /** 관리자 — 역할 변경 */
  'PUT /auth/member/{id}/role': { body: { role: 'ADMIN' | 'USER' | string }; res: ApiResponse<MemberResponse> };

  // ── AI 어시스턴트 — 래퍼 없음. 키 없음·실패는 503 {error}
  'POST /assistant/chat': { body: AssistantRequest; res: { reply: string } };
  'POST /assistant/chat/workspace': { body: AssistantRequest; res: { reply: string } };

  // ── 차단 — ApiResponse. 차단은 멱등, 자기 자신 400, 없는 회원 404
  'GET /blocks': { res: ApiResponse<BlockedMember[]> };
  'POST /blocks/{memberId}': { res: ApiResponse };
  'DELETE /blocks/{memberId}': { res: ApiResponse };

  // ── 업로드 — multipart(file, folder). JPEG·PNG·WebP·GIF, 20MB. folder에 `..`·`/`가 있으면 400 {error}
  'POST /upload/image': { body: FormData; res: { url: string; status: 'success' } };

  // ── 모임 — 래퍼 없음. 목록·피드·알림은 Spring Page ──
  'GET /gatherings': { query?: { status?: string; page?: number; size?: number }; res: SpringPage<GatheringResponse> };
  'GET /gatherings/my': { res: GatheringResponse[] };
  'GET /gatherings/{id}': { res: GatheringResponse };
  'POST /gatherings': { body: GatheringRequest; res: GatheringResponse };
  'PUT /gatherings/{id}': { body: GatheringRequest; res: GatheringResponse };
  'DELETE /gatherings/{id}': { res: void };
  'POST /gatherings/{id}/participation': { body: { status: 'PARTICIPATING' | 'NOT_PARTICIPATING'; reason?: string | null }; res: ParticipantResponse };
  'DELETE /gatherings/{id}/participation': { res: void };
  'GET /gatherings/{id}/participants': { res: ParticipantsResponse };
  'POST /gatherings/{id}/close-recruitment': { res: GatheringResponse };
  'GET /gatherings/{gatheringId}/place-poll': { res: PlacePollResponse };
  'PUT /gatherings/{gatheringId}/place-poll': { body: { options: { label?: string | null; spotId?: number | null }[] }; res: PlacePollResponse };
  'POST /gatherings/{gatheringId}/place-poll/vote': { body: { optionId: number | null }; res: PlacePollResponse };
  'GET /gatherings/{gatheringId}/posts': { query?: { page?: number; size?: number }; res: SpringPage<GatheringPostResponse> };
  'POST /gatherings/{gatheringId}/posts': { body: GatheringPostRequest; res: GatheringPostResponse };
  'DELETE /gatherings/posts/{postId}': { res: void };
  'POST /gatherings/posts/{postId}/like': { res: void };
  'DELETE /gatherings/posts/{postId}/like': { res: void };
  'POST /gatherings/posts/{postId}/comments': { body: { content: string }; res: GatheringPostComment };
  'GET /gatherings/{gatheringId}/album': { res: GatheringAlbumResponse };
  'GET /gatherings/{id}/instagram-candidates': { res: InstagramCandidate[] };
  'POST /gatherings/{id}/instagram-share': { body: InstagramShareRequest; res: { id: number; sharedAt: string | null } };
  'GET /gatherings/notifications': { query?: { page?: number; size?: number }; res: SpringPage<GatheringNotification> };
  'GET /gatherings/notifications/unread-count': { res: CountResponse };
  'PUT /gatherings/notifications/{id}/read': { res: void };
  'POST /gatherings/notifications/read-all': { res: void };
}

/** 어드민 API (별도 진입점, 기본 http://localhost:8081/api) — 래퍼 없이 DTO·PageResponse */
export interface AdminApiRoutes {
  'GET /admin/members': {
    query?: { search?: string; authority?: string; status?: string; page?: number; size?: number };
    res: AdminPage<AdminMemberDto>;
  };
  'GET /admin/members/{id}': { res: AdminMemberDto };
  'GET /admin/members/summary': { res: AdminMemberSummary };
  'POST /admin/members/export': { body: { search?: string | null; authority?: string | null; status?: string | null; reason: string }; res: AdminMemberExportRow[] };
  'POST /admin/members/{id}/reveal': { body: { reason: string }; res: { email: string | null; tel: string | null } };
  'GET /admin/members/{id}/history': { res: AdminActivityEntry[] };
  'GET /admin/members/{id}/notes': { res: AdminMemberNote[] };
  'POST /admin/members/{id}/notes': { body: { content: string }; res: AdminMemberNote };
  'DELETE /admin/members/{id}/notes/{noteId}': { res: AdminMessage };
  'PATCH /admin/members/{id}/role': { body: { authority: string }; res: AdminMessage };
  'PATCH /admin/members/{id}/status': { body: AdminMemberStatusRequest; res: AdminMessage };
  'DELETE /admin/members/{id}': { res: AdminMessage };

  'GET /admin/photos': { query?: AdminPhotoQuery; res: AdminPage<AdminPhotoDto> };
  'GET /admin/photos/{id}': { res: AdminPhotoDto };
  'DELETE /admin/photos/{id}': { res: AdminMessage };
  'PATCH /admin/photos/{id}/category-code': { body: { categoryCode: string | null }; res: AdminPhotoDto };
  'GET /admin/categories': { query?: { level?: number }; res: AdminCategoryDto[] | Record<string, AdminCategoryDto[]> };

  'GET /admin/series': { query?: { memberId?: number | string; search?: string; sortBy?: string; page?: number; size?: number }; res: AdminPage<AdminSeriesDto> };
  'GET /admin/series/curation': { query?: { featured?: boolean; search?: string; page?: number; size?: number }; res: AdminPage<AdminSeriesDto> };
  'PUT /admin/series/{id}/featured': { body: { featured: boolean }; res: AdminSeriesDto };
  'GET /admin/series/{id}': { res: AdminSeriesDto };
  'DELETE /admin/series/{id}': { res: AdminMessage };

  'GET /admin/portfolios': { query?: { memberId?: number | string; status?: string; visibility?: string; search?: string; sortBy?: string; page?: number; size?: number }; res: AdminPage<AdminPortfolioDto> };
  'GET /admin/portfolios/stats': { res: Record<string, number> };
  'GET /admin/portfolios/{id}': { res: AdminPortfolioDto };
  'PATCH /admin/portfolios/{id}/approve': { body: { adminNote?: string | null }; res: AdminPortfolioDto };
  'PATCH /admin/portfolios/{id}/reject': { body: { adminNote?: string | null }; res: AdminPortfolioDto };
  'PATCH /admin/portfolios/{id}/hide': { res: AdminPortfolioDto };
  'DELETE /admin/portfolios/{id}': { res: AdminMessage };

  'GET /admin/comments': { query?: { photoId?: number | string; memberId?: number | string; search?: string; page?: number; size?: number }; res: AdminPage<AdminCommentDto> };
  'GET /admin/comments/counts': { res: { total: number; today: number } };
  'DELETE /admin/comments/{id}': { res: AdminMessage & { deleted: number } };

  'GET /admin/inquiries': {
    query?: { senderId?: number | string; receiverId?: number | string; isRead?: boolean; shootType?: string; processStatus?: string; page?: number; size?: number };
    res: AdminPage<AdminInquiryDto>;
  };
  'PATCH /admin/inquiries/read-all': { res: AdminMessage & { count: number } };
  'PATCH /admin/inquiries/{id}/read': { res: AdminMessage };
  'PATCH /admin/inquiries/{id}/process-status': { body: { processStatus: string }; res: AdminMessage };
  'DELETE /admin/inquiries/{id}': { res: AdminMessage };

  'GET /admin/banners': { res: AdminBannerDto[] };
  'POST /admin/banners': { body: AdminBannerRequest; res: AdminBannerDto };
  'PUT /admin/banners/{id}': { body: AdminBannerRequest; res: AdminBannerDto };
  'DELETE /admin/banners/{id}': { res: AdminMessage };
  'PATCH /admin/banners/{id}/toggle': { res: AdminBannerDto };
  'PATCH /admin/banners/reorder': { body: { orderedIds: number[] }; res: AdminMessage };
  'GET /admin/popups': { res: AdminPopupDto[] };
  'POST /admin/popups': { body: AdminPopupRequest; res: AdminPopupDto };
  'PUT /admin/popups/{id}': { body: AdminPopupRequest; res: AdminPopupDto };
  'PATCH /admin/popups/{id}/toggle': { res: AdminPopupDto };
  'PATCH /admin/popups/reorder': { body: { orderedIds: number[] }; res: AdminMessage };
  'DELETE /admin/popups/{id}': { res: AdminMessage };
  'GET /admin/notices': { query?: { status?: string; type?: string; search?: string; page?: number; size?: number }; res: AdminPage<AdminNoticeDto> };
  'GET /admin/notices/{id}': { res: AdminNoticeDto };
  'POST /admin/notices': { body: AdminNoticeRequest; res: AdminNoticeDto };
  'PUT /admin/notices/{id}': { body: AdminNoticeRequest; res: AdminNoticeDto };
  'DELETE /admin/notices/{id}': { res: AdminMessage };

  'GET /admin/featured': { res: AdminFeaturedItem[] };
  'POST /admin/featured': { body: { photoId: number; startsAt?: string | null; endsAt?: string | null }; res: AdminFeaturedItem };
  'DELETE /admin/featured/{id}': { res: AdminMessage };
  'PATCH /admin/featured/reorder': { body: { orderedIds: number[] }; res: AdminFeaturedItem[] };

  'GET /admin/profile-content': { query: { type: string; memberId?: number | string; page?: number; size?: number }; res: AdminPage<AdminProfileContentItem> };
  'GET /admin/profile-content/counts': { res: Record<string, number> };
  'DELETE /admin/profile-content/{type}/{id}': { res: AdminMessage };

  'GET /admin/sort/photos': { query?: { memberId?: number | string }; res: SortPhotoDto[] };
  'PUT /admin/sort/photos': { body: AdminReorderItem[]; res: void };
  'GET /admin/sort/series': { res: SortSeriesDto[] };
  'PUT /admin/sort/series': { body: AdminReorderItem[]; res: void };
  'GET /admin/sort/series/{id}/photos': { res: SortSeriesPhotoDto[] };
  'PUT /admin/sort/series/{id}/photos': { body: AdminReorderItem[]; res: void };
  'GET /admin/sort/portfolios/{id}/items': { res: SortPortfolioItemDto[] };
  'PUT /admin/sort/portfolios/{id}/items': { body: AdminReorderItem[]; res: void };

  'GET /admin/bookings': { query?: { date?: string; status?: string; page?: number; size?: number }; res: SpringPage<AdminBookingDto> };
  'GET /admin/bookings/calendar': { query: { year: number; month: number }; res: Array<{ date: string; count: number }> };
  'GET /admin/bookings/this-week': { res: AdminBookingDto[] };
  'GET /admin/bookings/by-date': { query: { date: string }; res: AdminBookingDto[] };

  'GET /admin/transactions/summary': { res: AdminTransactionSummary };
  'GET /admin/transactions/meets': { query?: { status?: string; page?: number; size?: number }; res: AdminPage<AdminMeetRow> };
  'GET /admin/transactions/deliveries': { query?: { status?: string; page?: number; size?: number }; res: AdminPage<AdminDeliveryRow> };

  'GET /admin/gatherings': { query?: { status?: string; search?: string; page?: number; size?: number }; res: AdminPage<AdminGatheringDto> };
  'GET /admin/gatherings/counts': { res: Record<string, number> };
  'GET /admin/gatherings/{id}/posts': { res: AdminGatheringPost[] };
  'DELETE /admin/gatherings/posts/{postId}': { res: AdminMessage };

  'GET /admin/newsletter': { query?: { active?: boolean; search?: string; page?: number; size?: number }; res: AdminPage<AdminNewsletterSubscriber> };
  'GET /admin/newsletter/counts': { res: AdminNewsletterCounts };
  'POST /admin/newsletter/export': { body: { reason: string }; res: AdminNewsletterExportRow[] };

  'GET /admin/verifications': { query?: { status?: string; memberId?: number | string; page?: number; size?: number }; res: AdminPage<AdminVerificationDto> };
  'GET /admin/verifications/counts': { res: Record<string, number> };
  'POST /admin/verifications/{id}/approve': { res: AdminVerificationDto };
  'POST /admin/verifications/{id}/reject': { body: { reason: string }; res: AdminVerificationDto };

  'GET /admin/reports': { query?: { status?: string; targetType?: string; page?: number; size?: number }; res: AdminPage<AdminReportDto> };
  'GET /admin/reports/counts': { res: Record<string, number> };
  'GET /admin/reports/{id}': { res: AdminReportDto };
  'POST /admin/reports/{id}/process': { body: AdminReportProcessRequest; res: AdminReportDto };
  'POST /admin/reports/ai-triage/run': { query?: { limit?: number }; res: AdminTriageResult };

  'GET /admin/content-policy': { res: AdminContentPolicy };
  'PATCH /admin/content-policy': { body: Record<string, string>; res: AdminContentPolicy };
  'GET /admin/content-policy/maintenance': { res: { enabled: boolean } };
  'POST /admin/content-policy/maintenance/toggle': { body: { enabled: boolean }; res: { enabled: boolean; message: string } };

  /** 어드민 로그인 — 어드민 진입점의 /api/auth/login (앱 /auth/login과 응답이 다르다) */
  'POST /auth/login': { body: { email: string; password: string }; res: AdminLoginResponse };

  'GET /admin/stats/summary': { res: AdminStatsSummary };
  'GET /admin/stats/daily': { query?: { days?: number }; res: AdminDailyStat[] };
  'GET /admin/stats/top-photos': { query?: { sortBy?: string }; res: AdminTopPhoto[] };
  'GET /admin/stats/mood-dist': { res: AdminDistItem[] };
  'GET /admin/stats/shoot-type-dist': { res: AdminDistItem[] };
  'GET /admin/stats/photographers': { query?: { limit?: number }; res: AdminPhotographerStat[] };

  'GET /admin/system/status': { res: AdminSystemStatus };
  'POST /admin/system/gemini-test': { body: { prompt?: string }; res: { prompt: string; response: string } };
  'GET /admin/system/activity-logs': { query?: { adminId?: number | string; action?: string; page?: number; size?: number }; res: AdminPage<AdminActivityLog> };
  'GET /admin/system/activity-heatmap': { query?: { weeks?: number }; res: Array<{ day: string; count: number }> };

  'GET /admin/privacy-logs': {
    query?: { action?: string; adminId?: number | string; subjectMemberId?: number | string; days?: number; page?: number; size?: number };
    res: AdminPage<AdminPrivacyLogRow>;
  };
  'GET /admin/privacy-logs/summary': { res: AdminPrivacyLogSummary };
  'GET /admin/privacy-logs/verify': { res: AdminPrivacyLogVerify };
  'POST /admin/privacy-logs/inspections': { body: { note: string }; res: AdminMessage };

  'GET /admin/security-audit': {
    query?: { actionType?: string; success?: boolean; memberId?: number | string; ip?: string; days?: number; page?: number; size?: number };
    res: AdminPage<AdminSecurityAuditRow>;
  };
  'GET /admin/security-audit/summary': { res: AdminSecurityAuditSummary };
}

type Assert<T extends Record<string, RouteSpec>> = T;
export type _CheckApi = Assert<ApiRoutes>;
export type _CheckAdmin = Assert<AdminApiRoutes>;

/** 'PUT /booking/{id}/checklist' → { id: string | number } */
type ParamNames<P extends string> = P extends `${string}{${infer N}}${infer Rest}` ? N | ParamNames<Rest> : never;
export type PathParams<K extends string> = [ParamNames<K>] extends [never] ? undefined : Record<ParamNames<K>, string | number>;

export type RouteRes<R, K extends keyof R> = R[K] extends { res: infer X } ? X : never;
export type RouteBody<R, K extends keyof R> = R[K] extends { body: infer B } ? B : undefined;
export type RouteQuery<R, K extends keyof R> = R[K] extends { query?: infer Q } ? Q : undefined;
