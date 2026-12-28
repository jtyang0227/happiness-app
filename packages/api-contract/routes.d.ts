/**
 * 경로 표 — 키는 'METHOD /경로'(`/api` 뒤). 경로 변수는 `{id}`.
 * 클라이언트는 각 앱의 `api/typedApi.ts`(`apiCall(key, …)`)로 부르고, 서버 쪽은 `apps/api-rs/tests/contract_routes.rs`가
 * 여기 있는 경로가 Rust 라우터에 실제로 있는지 확인한다(없는 경로 호출 방지).
 */
import type { ApiResponse, CountResponse, PhotoEnvelope, PhotoMessage, PhotoPageEnvelope } from './envelope';
import type { AvailabilityResponse, MemberResponse } from './member';
import type { PhotoRequest, PhotoResponse, PhotoSale } from './photo';
import type { AppreciationState, SeriesRequest, SeriesResponse } from './series';
import type {
  GatheringAlbum, GatheringNotification, GatheringParticipant, GatheringParticipants, GatheringPost, GatheringPostComment, GatheringPostRequest,
  GatheringRequest, GatheringResponse, MyGatheringResponse, SpringPage,
} from './gathering';
import type { AnalyticsDaily, AnalyticsGenre, AnalyticsSummary, AnalyticsTopMetric, AnalyticsTopPhoto, AnalyticsTopWork, AnalyticsTrackRequest } from './analytics';
import type { DeliveryActionRequest, DeliveryCreateRequest, DeliveryDetail, DeliverySelection, DeliverySetResponse } from './delivery';
import type { PortfolioConfig, PortfolioResponse, PortfolioTemplateRequest, PortfolioTemplateResponse } from './portfolio';
import type {
  AvailabilitySettings, BlockedDateResponse, BookingCalendarResponse, BookingResponse, ReplyDraft, ReplyDraftKind,
  ChecklistUpdateRequest, PaymentUpdateRequest,
} from './booking';
import type { MeetAvailabilityMap, MeetCreateRequest, MeetLocationRequest, MeetMessageResponse, MeetResponse } from './meet';
import type { MyGallery, MyGalleryRequest, PublicGallery } from './gallery';
import type { MoodboardDetail, MoodboardItemState, MoodboardName, MoodboardShare, MoodboardSummary, SharedMoodboard } from './moodboard';
import type { AdminAuditLog, AdminComment, AdminMemberDetail, AdminNotice, AdminOpsBooking, AdminOpsGathering, AdminOpsInquiry, AdminOpsPage, AdminOpsStats, AdminPersonTag, AdminReport, AdminReportUpdate, AdminSystemStatus, AuditActionType, Notice, NoticeInput, ReportStatus } from './admin';
import type { CommentResponse, FollowCounts, InquiryRequest, InquiryResponse } from './social';
import type { SeatPlan, SeatPlanRequest, TicketNotice, TicketNudgeRequest, TicketNudgeResult, TicketSummary, VendorTime } from './ticket';
import type { ColorHunt, ColorHuntRequest } from './colorhunt';
import type { GatheringSuggestRequest, GatheringSuggestResult } from './aisuggest';
import type { DatePoll, DatePollOpenRequest, DatePollOpenResult, DatePollRequest, DatePollVoteRequest, HelperAskRequest, HelperAskResult, HelperNudgePreview, HelperNudgeResult, HelperShareRequest, HelperShareResult, HelperSignalRequest, HelperSignals } from './helper';
import type { CanaryFlags } from './flags';
import type { PhotoConsentRequest, PhotoCredits, PhotoPeopleRequest } from './photocredits';
import type {
  AchievementRequest, AchievementResponse, BrandRequest, BrandResponse, NewsletterSubscribeResult, NewsletterSubscribers,
  NewsletterUnsubscribeResult, PressAndAchievements, PressRequest, PressResponse, PricingRequest, PricingResponse,
  TestimonialRequest, TestimonialResponse,
} from './showcase';
import type {
  HolidayImportResult, HolidayRequest, OutingConfirmRequest, OutingConfirmResult, OutingPollCreateRequest, OutingPollDetail,
  OutingPollListItem, OutingPollUpdateRequest, OutingRemindResult, OutingVoteRequest, PublicHoliday,
} from './outing';
import type {
  AiRecommendation, BestPhotos, BestRanking, GatheringStory, GatheringStoryRequest, InstagramCandidate, InstagramShareRequest,
  InstagramShareResult, OutingHistory, OutingStateResult, PlacePoll, PlacePollRequest,
} from './snapday';
import type { AgentBoard, AgentConfirmRequest, AgentConfirmResult, AgentEntrustRequest, AgentPlanRequest, AgentPlanResult, AgentStartRequest, AgentStartResult, AgentUpdateRequest, HappyChatRequest, HappyChatResult, HappyGuideRequest, HappyGuideResult } from './agent';

export interface RouteSpec {
  res: unknown;
  body?: unknown;
  query?: Record<string, unknown>;
}

export interface ApiRoutes {
  // 회원
  'GET /auth/check-email': { query: { email: string }; res: ApiResponse<AvailabilityResponse> };
  'GET /auth/check-profile-name': { query: { name: string }; res: ApiResponse<AvailabilityResponse> };
  'GET /auth/member/{id}': { res: ApiResponse<MemberResponse> };
  /** 관리자 전용, 연락처 마스킹. 값은 res.data (배열) — res 자체가 배열이 아니다 */
  'GET /auth/members': { res: ApiResponse<MemberResponse[]> };
  // 앱 웹 /admin — 관리자(WM·SA)만
  /** ADMIN이면 SA, 그 밖은 US */
  'PUT /auth/member/{id}/role': { body: { role: 'USER' | 'ADMIN' }; res: ApiResponse<MemberResponse> };
  'PUT /auth/member/{id}/status': { body: { status: 'ACTIVE' | 'SUSPENDED' }; res: ApiResponse<MemberResponse> };
  'DELETE /auth/member/{id}': { res: ApiResponse };
  'GET /admin/ops/stats': { res: ApiResponse<AdminOpsStats> };
  'GET /admin/ops/inquiries': { query?: { page?: number; size?: number }; res: ApiResponse<AdminOpsPage<AdminOpsInquiry>> };
  'GET /admin/ops/bookings': { query?: { status?: string; page?: number; size?: number }; res: ApiResponse<AdminOpsPage<AdminOpsBooking>> };
  'GET /admin/ops/gatherings': { query?: { status?: string; page?: number; size?: number }; res: ApiResponse<AdminOpsPage<AdminOpsGathering>> };
  'GET /admin/members/{id}/detail': { res: ApiResponse<AdminMemberDetail> };
  'GET /admin/comments': { query?: { q?: string; page?: number; size?: number }; res: ApiResponse<AdminOpsPage<AdminComment>> };
  /** 답글까지 지우고 걸린 신고는 처리 완료로 */
  'DELETE /admin/comments/{id}': { res: ApiResponse<{ deleted: number }> };
  'GET /admin/tags': { query?: { q?: string }; res: ApiResponse<{ tags: AdminPersonTag[]; totalTags: number }> };
  /** 그 회원을 가리키는 사람 태그 전부 */
  'DELETE /admin/tags/{memberId}': { res: ApiResponse<{ deleted: number }> };
  'GET /admin/system': { res: ApiResponse<AdminSystemStatus> };
  'GET /admin/audit': { query?: { type?: AuditActionType; memberId?: number; target?: number; page?: number; size?: number }; res: ApiResponse<AdminOpsPage<AdminAuditLog>> };
  'GET /admin/notices': { res: ApiResponse<AdminNotice[]> };
  'POST /admin/notices': { body: NoticeInput; res: ApiResponse<AdminNotice> };
  'PUT /admin/notices/{id}': { body: NoticeInput; res: ApiResponse<AdminNotice> };
  'DELETE /admin/notices/{id}': { res: ApiResponse };
  /** 공개 — 지금 켜져 있고 기간 안인 것 */
  'GET /notices/active': { res: ApiResponse<Notice[]> };
  'PUT /admin/series/{id}/featured': { body: { featured: boolean }; res: { id: number; featured: boolean } };
  'GET /admin/reports': { query?: { status?: ReportStatus | 'ALL'; page?: number; size?: number }; res: SpringPage<AdminReport> };
  'PUT /admin/reports/{id}': { body: AdminReportUpdate; res: AdminReport };
  /** 래퍼 없는 배열 */
  'GET /auth/members/search': { query: { q: string; size?: number }; res: MemberResponse[] };

  // 사진 — PhotoController 래퍼 {data,status}
  'GET /photos': {
    query?: { keyword?: string; colorMood?: string; memberId?: number; imageRatio?: string; genre?: string; sortBy?: string; order?: string; tags?: string; page?: number; size?: number };
    res: PhotoPageEnvelope<PhotoResponse[]>;
  };

  /** 쉬운 등록(multipart: file + meta=JSON QuickUploadMeta). 요청 1번에 저장·썸네일·색 분석까지. FormData로 보낸다 */
  'POST /photos/quick': { body: FormData; res: PhotoEnvelope<PhotoResponse> };
  /** 공개. 없으면 404 */
  'GET /photos/{id}': { res: PhotoEnvelope<PhotoResponse> };
  /** 공개. 메타데이터 점수(장르·색·서브장르·대표색), size 기본 12·최대 24 */
  'GET /photos/{id}/similar': { query?: { size?: number }; res: PhotoEnvelope<PhotoResponse[]> };
  'POST /photos': { body: PhotoRequest; res: PhotoEnvelope<PhotoResponse> };
  /** 주인·관리자만(아니면 403) */
  'PUT /photos/{id}': { body: PhotoRequest; res: PhotoEnvelope<PhotoResponse> };
  'DELETE /photos/{id}': { res: PhotoMessage };
  /** 판매 정보. 주인·관리자만(아니면 403), 적은 적 없으면 빈 값 */
  'GET /photos/{id}/sale': { res: PhotoEnvelope<PhotoSale> };
  'PUT /photos/{id}/sale': { body: PhotoSale; res: PhotoEnvelope<PhotoSale> };
  /** memberId는 본인·관리자만(아니면 403). 본문 없이 보낸다 — null 본문은 서버가 400(엄격 JSON) */
  'POST /photos/{id}/likes': { query: { memberId: number }; res: PhotoMessage };
  'DELETE /photos/{id}/likes': { query: { memberId: number }; res: PhotoMessage };
  'POST /photos/{id}/saves': { query: { memberId: number }; res: PhotoMessage };
  'DELETE /photos/{id}/saves': { query: { memberId: number }; res: PhotoMessage };

  // 시리즈(작업) — 래퍼 없음. 공개 목록은 초안 제외, mine은 초안 포함(인증)
  'GET /series': { query: { memberId: number }; res: SeriesResponse[] };
  'GET /series/mine': { res: SeriesResponse[] };
  /** 공개. 초안은 작가 본인·관리자 외 404 */
  'GET /series/{id}': { res: SeriesResponse };
  'POST /series': { body: SeriesRequest; res: SeriesResponse };
  /** 본인만(아니면 403). pinned:true면 같은 작가의 다른 대표 작업은 해제 */
  'PUT /series/{id}': { body: SeriesRequest; res: SeriesResponse };
  'DELETE /series/{id}': { res: void };
  /** photoId는 본문의 숫자(쿼리 아님 — 모바일이 쿼리로 보내 400이던 버그). 이미 있으면 409 */
  'POST /series/{id}/photos': { body: { photoId: number; displayOrder?: number }; res: void };
  'DELETE /series/{id}/photos/{photoId}': { res: void };
  'GET /series/{id}/appreciation': { res: AppreciationState };
  /** 멱등. 본인 작업은 400 */
  'POST /series/{id}/appreciation': { res: AppreciationState };
  'DELETE /series/{id}/appreciation': { res: AppreciationState };

  // 포트폴리오 — 래퍼 없음. 조회 공개, 템플릿 저장은 본인·관리자
  'GET /portfolio/{profileName}': { res: PortfolioResponse };
  'GET /portfolio/{profileName}/config': { res: PortfolioConfig };
  'PUT /portfolio/{profileName}/template': { body: PortfolioTemplateRequest; res: PortfolioTemplateResponse };

  // 납품 — 래퍼 없음. 토큰 경로는 공개(비밀번호는 본문으로만, 쿼리 금지)
  'POST /delivery': { body: DeliveryCreateRequest; res: DeliverySetResponse };
  'GET /delivery': { res: DeliverySetResponse[] };
  'GET /delivery/{token}': { res: DeliveryDetail };
  'POST /delivery/{token}': { body: { password?: string | null }; res: DeliveryDetail };
  'PUT /delivery/{token}/view': { res: void };
  'PUT /delivery/{token}/approve': { body: DeliveryActionRequest; res: void };
  'PUT /delivery/{token}/reject': { body: DeliveryActionRequest; res: void };
  'GET /delivery/{id}/selections': { res: DeliverySelection[] };
  'DELETE /delivery/{id}': { res: void };

  // 작가 분석 — 래퍼 없음, 본인·관리자만
  'POST /analytics/track': { body: AnalyticsTrackRequest; res: void };
  'GET /analytics/summary': { query: { memberId: number; period?: number }; res: AnalyticsSummary };
  'GET /analytics/daily': { query: { memberId: number; period?: number }; res: AnalyticsDaily[] };
  'GET /analytics/top-photos': { query: { memberId: number; metric?: AnalyticsTopMetric; limit?: number }; res: AnalyticsTopPhoto[] };
  'GET /analytics/top-works': { query: { memberId: number; period?: number; limit?: number }; res: AnalyticsTopWork[] };
  'GET /analytics/genre-distribution': { query: { memberId: number }; res: AnalyticsGenre[] };

  // 예약 — 래퍼 없음
  'GET /booking': { query?: { status?: string }; res: BookingResponse[] };
  'GET /booking/{profileName}/availability': { query?: { year?: number; month?: number }; res: BookingCalendarResponse };
  'GET /booking/{id}/reply-draft': { query?: { kind?: ReplyDraftKind }; res: ReplyDraft };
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
  'POST /meets': { body: MeetCreateRequest; res: MeetResponse };
  'GET /meets': { res: MeetResponse[] };
  'GET /meets/pending-count': { res: CountResponse };
  'GET /meets/{id}': { res: MeetResponse };
  'PUT /meets/{id}/respond': { body: { action: 'accept' | 'reject' }; res: void };
  /** 보낸 목록으로 내 가능 날짜·시간을 통째로 바꾼다. PENDING 수신자가 보내면 NEGOTIATING으로 */
  'POST /meets/{id}/availability': { body: { dates: string[]; times?: string[] | null }; res: void };
  'GET /meets/{id}/availability': { res: MeetAvailabilityMap };
  'PUT /meets/{id}/confirm': { body: { date: string; time?: string | null }; res: void };
  'PUT /meets/{id}/location': { body: MeetLocationRequest; res: void };
  'PUT /meets/{id}/cancel': { res: void };
  'PUT /meets/{id}/complete': { res: void };
  'GET /meets/{id}/messages': { res: MeetMessageResponse[] };
  'POST /meets/{id}/messages': { body: { content: string }; res: MeetMessageResponse };
  // 무드보드 — 래퍼 없음, 공유 보기만 공개
  'GET /moodboards': { query?: { photoId?: number }; res: MoodboardSummary[] };
  'POST /moodboards': { body: { name: string }; res: MoodboardName };
  'GET /moodboards/{id}': { res: MoodboardDetail };
  'PUT /moodboards/{id}': { body: { name: string }; res: MoodboardName };
  'DELETE /moodboards/{id}': { res: void };
  'POST /moodboards/{id}/photos': { body: { photoId: number }; res: MoodboardItemState };
  'DELETE /moodboards/{id}/photos/{photoId}': { res: MoodboardItemState };
  'PUT /moodboards/{id}/share': { body: { enabled: boolean }; res: MoodboardShare };
  'GET /moodboards/shared/{token}': { res: SharedMoodboard };
  'GET /portfolio/{profileName}/gallery': { res: PublicGallery };
  'GET /gallery/mine': { res: MyGallery };
  'PUT /gallery/mine': { body: MyGalleryRequest; res: MyGallery };
  'GET /auth/members/search': { query: { q: string; size?: number }; res: MemberResponse[] };

  // 문의 — 래퍼 없음. 접수는 공개
  'POST /inquiry': { body: InquiryRequest; res: { message: string; id: number } };
  'GET /inquiry/inbox': { query: { memberId: number }; res: InquiryResponse[] };
  'GET /inquiry/inbox/unread-count': { query: { memberId: number }; res: CountResponse };
  'GET /inquiry/{id}/reply-draft': { res: ReplyDraft };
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

  // 모임 — 래퍼 없음. 목록·상세 공개, 나머지 인증
  'GET /gatherings': { query?: { status?: string; page?: number; size?: number }; res: SpringPage<GatheringResponse> };
  'GET /gatherings/my': { res: MyGatheringResponse[] };
  'GET /gatherings/{id}': { res: GatheringResponse };
  'POST /gatherings': { body: GatheringRequest; res: GatheringResponse };
  /** 만든 사람만 */
  'PUT /gatherings/{id}': { body: GatheringRequest; res: GatheringResponse };
  'DELETE /gatherings/{id}': { res: void };
  /** 정원 초과면 서버가 WAITING으로. 모집이 끝나면 400 */
  'POST /gatherings/{id}/participation': { body: { status: 'PARTICIPATING' | 'NOT_PARTICIPATING'; reason?: string | null }; res: GatheringParticipant };
  'DELETE /gatherings/{id}/participation': { res: void };
  /** 만든 사람만(아니면 403) */
  'GET /gatherings/{id}/participants': { res: GatheringParticipants };
  'POST /gatherings/{id}/close-recruitment': { res: GatheringResponse };

  // 모임 피드 — 조회 공개(ONGOING·ENDED만, 아니면 400), 쓰기·좋아요·댓글은 참여 확정 회원·만든 사람
  'GET /gatherings/{gatheringId}/posts': { query?: { page?: number; size?: number }; res: SpringPage<GatheringPost> };
  /** ENDED만 */
  'GET /gatherings/{gatheringId}/album': { res: GatheringAlbum };
  /** ONGOING만. 내용·사진 중 하나 이상 */
  'POST /gatherings/{gatheringId}/posts': { body: GatheringPostRequest; res: GatheringPost };
  /** 작성자만(아니면 403) */
  'DELETE /gatherings/posts/{postId}': { res: void };
  /** 이미 눌렀으면 409 */
  'POST /gatherings/posts/{postId}/like': { res: void };
  /** 기록이 없으면 404 */
  'DELETE /gatherings/posts/{postId}/like': { res: void };
  'POST /gatherings/posts/{postId}/comments': { body: { content: string }; res: GatheringPostComment };

  // 모임 알림 — 래퍼 없음, 본인 것만
  'GET /gatherings/notifications': { query?: { page?: number; size?: number }; res: SpringPage<GatheringNotification> };
  'PUT /gatherings/notifications/{id}/read': { res: void };
  'POST /gatherings/notifications/read-all': { res: void };

  // 알림 수 — 래퍼 없음
  'GET /gatherings/notifications/unread-count': { res: CountResponse };

  // 공연·전시 모임 예매 도우미 — 래퍼 없음. 조회 공개, 메모는 참여·대기자·만든 사람만(그 외 403)
  'GET /gatherings/{gatheringId}/ticket': { res: TicketSummary };
  'GET /gatherings/{gatheringId}/ticket/vendor-time': { res: VendorTime };
  'POST /gatherings/{gatheringId}/ticket/nudge': { body: TicketNudgeRequest; res: TicketNudgeResult };
  /** 인증, multipart(image 선택 6MB + url·text) — FormData로 보낸다. 10분 10번(429) */
  'POST /gatherings/ticket-notice': { body: FormData; res: TicketNotice };
  'GET /gatherings/{gatheringId}/color-hunt': { res: ColorHunt };
  'PUT /gatherings/{gatheringId}/color-hunt': { body: ColorHuntRequest; res: { colors: ColorHunt['colors'] } };
  /** 인증, 10분 10번(같은 제목은 1시간 캐시, 횟수 안 셈), 2글자 미만 400, 초과 429 */
  'POST /gatherings/ai-suggest': { body: GatheringSuggestRequest; res: GatheringSuggestResult };
  // 모임 속 도우미 핀 — 래퍼 없음, 로그인 필요. 더 모으기는 모임장만(403)·모임당 한 번(409), 묻기는 10분 10번(429)
  'GET /gatherings/{gatheringId}/helper/nudge': { res: HelperNudgePreview };
  'POST /gatherings/{gatheringId}/helper/nudge': { res: HelperNudgeResult };
  'POST /gatherings/{gatheringId}/helper/ask': { body: HelperAskRequest; res: HelperAskResult };
  'GET /gatherings/{gatheringId}/helper/signals': { res: HelperSignals };
  'POST /gatherings/{gatheringId}/helper/signal': { body: HelperSignalRequest; res: HelperSignals };
  /** 카톡·메일 문구 — 규칙 문구, polish=true면 AI가 다듬기(10분 10번 429) */
  'POST /gatherings/{gatheringId}/helper/share': { body: HelperShareRequest; res: HelperShareResult };
  /** 다음 출사 날짜 투표 — 참여자·모임장만(403), 후보 설정은 모임장·끝난 모임만, 응답 뒤 409 */
  'GET /gatherings/{gatheringId}/date-poll': { res: DatePoll };
  'PUT /gatherings/{gatheringId}/date-poll': { body: DatePollRequest; res: DatePoll };
  'POST /gatherings/{gatheringId}/date-poll/vote': { body: DatePollVoteRequest; res: DatePoll };
  'POST /gatherings/{gatheringId}/date-poll/open': { body: DatePollOpenRequest; res: DatePollOpenResult };
  /** 핀 에이전트 — 한 줄 → 계획(규칙만, 저장 안 함) */
  'POST /gatherings/agent/plan': { body: AgentPlanRequest; res: AgentPlanResult };
  'POST /gatherings/agent/chat': { body: HappyChatRequest; res: HappyChatResult };
  /** 핀 길잡이 — 앱 어디서든(로그인 선택) */
  'POST /happy/chat': { body: HappyGuideRequest; res: HappyGuideResult };
  /** 계획대로 모임을 만들고 맡기기(하루 5번) */
  'POST /gatherings/agent': { body: AgentStartRequest; res: AgentStartResult };
  /** 진행표 — 모임장만 */
  'GET /gatherings/{gatheringId}/agent': { res: AgentBoard };
  /** 이미 연 모임 맡기기 */
  'POST /gatherings/{gatheringId}/agent': { body: AgentEntrustRequest; res: AgentBoard };
  /** 멈추기·다시 맡기기·자동 범위 바꾸기 */
  'PUT /gatherings/{gatheringId}/agent': { body: AgentUpdateRequest; res: AgentBoard };
  /** 확인 카드 — 보내기(DO) 또는 안 함(SKIP) */
  'POST /gatherings/{gatheringId}/agent/confirm': { body: AgentConfirmRequest; res: AgentConfirmResult };

  // 포트폴리오 신뢰 신호(래퍼 없음, 삭제 204) — 공개 조회는 /member/{memberId}
  'GET /testimonials/member/{memberId}': { res: TestimonialResponse[] };
  'POST /testimonials': { body: TestimonialRequest; res: TestimonialResponse };
  'PUT /testimonials/{id}': { body: TestimonialRequest; res: TestimonialResponse };
  'DELETE /testimonials/{id}': { res: void };
  'GET /press/member/{memberId}': { res: PressAndAchievements };
  'POST /press': { body: PressRequest; res: PressResponse };
  'DELETE /press/{id}': { res: void };
  'POST /press/achievements': { body: AchievementRequest; res: AchievementResponse };
  'DELETE /press/achievements/{id}': { res: void };
  /** 공개 — 켜 둔(active) 패키지만 */
  'GET /pricing/member/{memberId}': { res: PricingResponse[] };
  /** 내 패키지 전부(꺼 둔 것 포함) */
  'GET /pricing/my': { res: PricingResponse[] };
  'POST /pricing': { body: PricingRequest; res: PricingResponse };
  'PUT /pricing/{id}': { body: PricingRequest; res: PricingResponse };
  'DELETE /pricing/{id}': { res: void };
  'GET /brands/member/{memberId}': { res: BrandResponse[] };
  'POST /brands': { body: BrandRequest; res: BrandResponse };
  'PUT /brands/{id}': { body: BrandRequest; res: BrandResponse };
  'DELETE /brands/{id}': { res: void };
  'POST /newsletter/subscribe/{memberId}': { body: { email: string }; res: NewsletterSubscribeResult };
  'GET /newsletter/unsubscribe/{token}': { res: NewsletterUnsubscribeResult };
  'GET /newsletter/subscribers': { res: NewsletterSubscribers };

  // SNAPDAY 월간 출사 투표·공휴일(래퍼 없음) — 조회 공개, 운영은 관리자
  'GET /outing/polls': { query: { year: number }; res: OutingPollListItem[] };
  'GET /outing/polls/{id}': { res: OutingPollDetail };
  'POST /outing/polls': { body: OutingPollCreateRequest; res: OutingPollDetail };
  'PUT /outing/polls/{id}': { body: OutingPollUpdateRequest; res: OutingPollDetail };
  'DELETE /outing/polls/{id}': { res: void };
  'POST /outing/polls/{id}/options': { body: { date: string }; res: OutingPollDetail };
  'DELETE /outing/polls/{id}/options/{optionId}': { res: OutingPollDetail };
  'PUT /outing/polls/{id}/votes': { body: OutingVoteRequest; res: OutingPollDetail };
  'POST /outing/polls/{id}/close': { res: OutingPollDetail };
  'POST /outing/polls/{id}/reopen': { res: OutingPollDetail };
  'POST /outing/polls/{id}/remind': { res: OutingRemindResult };
  'POST /outing/polls/{id}/confirm': { body: OutingConfirmRequest; res: OutingConfirmResult };
  'GET /outing/holidays': { query: { year: number }; res: PublicHoliday[] };
  'POST /outing/holidays/import': { query: { year: number }; res: HolidayImportResult };
  'POST /outing/holidays': { body: HolidayRequest; res: PublicHoliday };
  'DELETE /outing/holidays/{date}': { res: void };

  // 모임 하위 — 장소 투표·출사 시작/끝·AI 추천·베스트 포토·스토리·내 출사 기록·Instagram(래퍼 없음)
  'GET /gatherings/{gatheringId}/place-poll': { res: PlacePoll };
  'PUT /gatherings/{gatheringId}/place-poll': { body: PlacePollRequest; res: PlacePoll };
  'POST /gatherings/{gatheringId}/place-poll/vote': { body: { optionId: number }; res: PlacePoll };
  'POST /gatherings/{id}/start': { res: OutingStateResult };
  'POST /gatherings/{id}/end': { res: OutingStateResult };
  /** 최근 20개 */
  'GET /gatherings/{id}/ai-recommendations': { res: AiRecommendation[] };
  /** 10분 5번, 키 없으면 SAMPLE */
  'POST /gatherings/{id}/ai-recommendations': { body: { question?: string }; res: AiRecommendation };
  'GET /gatherings/{id}/best': { res: BestPhotos };
  'POST /gatherings/{id}/best/{photoId}': { res: BestPhotos };
  'DELETE /gatherings/{id}/best/{photoId}': { res: BestPhotos };
  'GET /gatherings/best/ranking': { query?: { year?: number; month?: number; size?: number }; res: BestRanking };
  'GET /gatherings/{id}/stories': { res: GatheringStory[] };
  'POST /gatherings/{id}/stories': { body: GatheringStoryRequest; res: GatheringStory };
  'DELETE /gatherings/stories/{storyId}': { res: void };
  /** 최근 100개 */
  'GET /gatherings/stories/mine': { res: GatheringStory[] };
  'GET /gatherings/my/history': { res: OutingHistory };
  'GET /gatherings/{id}/instagram-candidates': { res: InstagramCandidate[] };
  'POST /gatherings/{id}/instagram-share': { body: InstagramShareRequest; res: InstagramShareResult };
  // 출사 뒤 사진·태그 정리 — 누가 나왔나·표시 허락(인스타 꾸러미는 웹이 만든다)
  'GET /gatherings/{id}/photo-credits': { res: PhotoCredits };
  'PUT /gatherings/{id}/photo-credits/photos/{photoId}': { body: PhotoPeopleRequest; res: PhotoCredits };
  'PUT /gatherings/{id}/photo-credits/photos/{photoId}/consent': { body: PhotoConsentRequest; res: PhotoCredits };

  // 카나리 — 로그인 회원 기준 켜진 플래그
  'GET /flags': { res: CanaryFlags };
  'PUT /gatherings/{gatheringId}/seat-plan': { body: SeatPlanRequest; res: SeatPlan };
}

type Assert<T extends Record<string, RouteSpec>> = T;
export type _CheckApi = Assert<ApiRoutes>;

/** 'PUT /booking/{id}/checklist' → { id: string | number } */
type ParamNames<P extends string> = P extends `${string}{${infer N}}${infer Rest}` ? N | ParamNames<Rest> : never;
export type PathParams<K extends string> = [ParamNames<K>] extends [never] ? undefined : Record<ParamNames<K>, string | number>;

export type RouteRes<R, K extends keyof R> = R[K] extends { res: infer X } ? X : never;
export type RouteBody<R, K extends keyof R> = R[K] extends { body: infer B } ? B : undefined;
export type RouteQuery<R, K extends keyof R> = R[K] extends { query?: infer Q } ? Q : undefined;
