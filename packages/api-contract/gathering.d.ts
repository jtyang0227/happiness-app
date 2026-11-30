import type { LocalDateTime } from './envelope';

/** Spring Data PageImpl을 Jackson이 그대로 낸 모양(모임 목록·피드·알림) */
export interface SpringPage<T> {
  content: T[];
  totalPages: number;
  totalElements: number;
  last: boolean;
  size: number;
  number: number;
  numberOfElements: number;
  first: boolean;
  empty: boolean;
  pageable?: unknown;
  sort?: unknown;
}

export type GatheringStatus = 'RECRUITING' | 'RECRUITMENT_CLOSED' | 'SCHEDULED' | 'ONGOING' | 'ENDED';
export type ParticipantStatus = 'PARTICIPATING' | 'WAITING' | 'NOT_PARTICIPATING' | 'CANCELLED';

/** GatheringController — 모임(래퍼 없음) */
export interface GatheringResponse {
  id: number;
  title: string;
  description: string | null;
  detailDescription: string | null;
  location: string;
  startDateTime: LocalDateTime | null;
  endDateTime: LocalDateTime | null;
  maxParticipants: number;
  recruitmentEndDateTime: LocalDateTime | null;
  status: GatheringStatus | string;
  thumbnailUrl: string | null;
  preparationNote: string | null;
  fee: string | null;
  shootTheme: string | null;
  locationIntro: string | null;
  referenceImageUrl: string | null;
  hashtags: string | null;
  createdBy: number;
  createdAt: LocalDateTime | null;
  spotId: number | null;
  spotName: string | null;
  spotRegion: string | null;
  spotLat: number | null;
  spotLng: number | null;
  beginnerFriendly: boolean;
  portraitConsentRule: boolean;
  participantCount: number;
  waitingCount: number;
}

/** 생성·수정 요청 — 날짜는 LocalDateTime 문자열('2026-12-01T10:00:00'). 수정 시 spotId 0 = 스팟 해제 */
export interface GatheringRequest {
  title?: string | null;
  description?: string | null;
  detailDescription?: string | null;
  location?: string | null;
  startDateTime?: string | null;
  endDateTime?: string | null;
  maxParticipants?: number | null;
  recruitmentEndDateTime?: string | null;
  thumbnailUrl?: string | null;
  preparationNote?: string | null;
  fee?: string | null;
  shootTheme?: string | null;
  locationIntro?: string | null;
  referenceImageUrl?: string | null;
  hashtags?: string | null;
  spotId?: number | null;
  beginnerFriendly?: boolean | null;
  portraitConsentRule?: boolean | null;
}

export interface ParticipantResponse {
  id: number;
  memberId: number;
  status: ParticipantStatus | string;
  /** 미참여 사유 — 만든 사람 화면에서만 의미 있음 */
  reason: string | null;
  joinedAt: LocalDateTime | null;
}

export interface ParticipantsResponse {
  participating: ParticipantResponse[];
  waiting: ParticipantResponse[];
  notParticipating: ParticipantResponse[];
  participantCount: number;
  waitingCount: number;
  maxParticipants: number;
}

export interface PlacePollOption {
  id: number;
  label: string;
  spotId: number | null;
  voteCount: number;
}

export interface PlacePollResponse {
  options: PlacePollOption[];
  totalVotes: number;
  open: boolean;
  myOptionId: number | null;
  winnerOptionId: number | null;
}

export interface GatheringPostPhoto {
  id: number;
  imageUrl: string;
  caption: string | null;
  sortOrder: number | null;
}

export interface GatheringPostComment {
  id: number;
  gatheringPostId: number;
  memberId: number;
  memberName: string;
  memberAvatarUrl: string | null;
  content: string;
  createdAt: LocalDateTime | null;
}

export interface GatheringPostResponse {
  id: number;
  gatheringId: number;
  memberId: number;
  memberName: string;
  memberAvatarUrl: string | null;
  content: string | null;
  hashtags: string | null;
  wantsFeedback: boolean;
  photos: GatheringPostPhoto[];
  likeCount: number;
  commentCount: number;
  comments: GatheringPostComment[];
  likedByMe: boolean;
  createdAt: LocalDateTime | null;
}

export interface GatheringPostRequest {
  content?: string | null;
  hashtags?: string | null;
  wantsFeedback?: boolean | null;
  photos?: { imageUrl: string; caption?: string | null; sortOrder?: number | null }[];
}

export interface GatheringAlbumResponse {
  gatheringId: number;
  title: string;
  photoCount: number;
  postCount: number;
  participantCount: number;
  photos: { imageUrl: string; caption: string | null; postId: number; createdAt: LocalDateTime | null }[];
}

export interface GatheringNotification {
  id: number;
  gatheringId: number;
  type: string;
  message: string;
  relatedPostId: number | null;
  /** 읽음 키는 `read`(Spring Jackson이 isRead getter를 read로 냄) */
  read: boolean;
  createdAt: LocalDateTime | null;
}

export interface InstagramCandidate {
  memberId: number;
  name: string;
  avatarUrl: string | null;
  instagramId: string | null;
}

export interface InstagramShareRequest {
  gatheringPostId?: number | null;
  template: 'PHOTO_ONLY' | 'PHOTO_PARTICIPANTS' | 'PHOTO_TEXT';
  captionText?: string | null;
  taggedMemberIds?: number[];
}
