/**
 * 경로 표 — 키는 'METHOD /경로'(앱 API는 `/api` 뒤, 어드민 API도 `/api` 뒤). 경로 변수는 `{id}`.
 * 클라이언트는 각 앱의 `api/typedApi.ts`(`apiCall(key, …)`)로 부르고, 서버 쪽은 `apps/api/test/unit/contract-routes.test.ts`가
 * 여기 있는 경로가 Nest에 실제로 있는지 확인한다(없는 경로 호출 방지).
 */
import type { AdminPage, ApiResponse, CountResponse, PhotoEnvelope, PhotoPageEnvelope } from './envelope';
import type { AvailabilityResponse, MemberResponse } from './member';
import type { GenreCount, PhotoMessage, PhotoRequest, PhotoResponse } from './photo';
import type {
  AvailabilitySettings, BlockedDateResponse, BookingCalendarResponse, BookingResponse,
  ChecklistUpdateRequest, PaymentUpdateRequest,
} from './booking';
import type { MeetMessageResponse } from './meet';
import type { AdminMemberDto } from './admin';
import type { AppreciationResponse, DiscoverQuery, DiscoverWork, SeriesRequest, SeriesResponse, SlicePage } from './series';
import type {
  GatheringAlbumResponse, GatheringNotification, GatheringPostComment, GatheringPostRequest, GatheringPostResponse,
  GatheringRequest, GatheringResponse, InstagramCandidate, InstagramShareRequest, ParticipantResponse, ParticipantsResponse,
  PlacePollResponse, SpringPage,
} from './gathering';
import type { DeliveryActionRequest, DeliveryCreateRequest, DeliveryDetailResponse, DeliverySelection, DeliverySetResponse } from './delivery';
import type { CommentResponse, FollowCounts, InquiryRequest, InquiryResponse } from './social';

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
