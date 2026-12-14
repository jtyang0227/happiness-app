/**
 * 모임 하위 기능 — 장소 투표·출사 시작/끝·AI 출사 추천·베스트 포토·스토리·내 출사 기록·Instagram 공유(전부 래퍼 없음).
 * 서버: gathering.controller(장소 투표)·gathering-snapday·gathering-ai·gathering-post(Instagram).
 */
import type { LocalDateTime } from './envelope';
import type { GatheringStatus } from './gathering';

// ── 장소 투표 ─────────────────────────────────────────────────────────

export interface PlacePollOption {
  id: number;
  label: string;
  /** 예전 출사 스팟 후보(스팟 기능은 12-01 제거, 기존 값만 읽는다) */
  spotId: number | null;
  voteCount: number;
}

/** 조회·후보 설정·투표가 모두 이 모양을 돌려준다 */
export interface PlacePoll {
  options: PlacePollOption[];
  totalVotes: number;
  /** 모집 중일 때만 true */
  open: boolean;
  /** 로그인 회원의 표(없으면 null) */
  myOptionId: number | null;
  /** 모집이 끝난 뒤 최다 득표(동점은 먼저 등록된 후보) */
  winnerOptionId: number | null;
}

/** 모임장 — 0개(투표 없애기) 또는 2~5개, 표가 생기면 409 */
export interface PlacePollRequest {
  options: { label?: string | null; spotId?: number | string | null }[];
}

// ── 출사 시작·끝(모임장·관리자) ────────────────────────────────────────

export interface OutingStateResult {
  id: number;
  status: Extract<GatheringStatus, 'ONGOING' | 'ENDED'>;
}

// ── AI 출사 추천 ──────────────────────────────────────────────────────

export interface AiPlace {
  name: string;
  area: string;
  reason: string;
  bestTime: string;
  shootingPoints: string[];
  concept: string;
  rainAlternative: string;
}

/** 모델 출력은 서버가 이 모양으로 정리한다(모르는 키 버림·길이 자름) — 화면은 글자로만 그린다 */
export interface AiResult {
  summary: string;
  season: string;
  places: AiPlace[];
  foods: { name: string; note: string }[];
  restaurantTip: string;
  transport: string;
  parking: string;
  weatherNote: string;
  cautions: string[];
}

export interface AiRecommendation {
  id: number;
  /** AI(Gemini) | SAMPLE(키 없음·꺼 둠) */
  source: 'AI' | 'SAMPLE' | string;
  model: string | null;
  question: string | null;
  memberId: number;
  result: AiResult;
  createdAt: LocalDateTime | null;
}

// ── 베스트 포토 ───────────────────────────────────────────────────────

export interface BestPhoto {
  photoId: number;
  imageUrl: string;
  caption: string | null;
  postId: number;
  memberId: number;
  memberName: string;
  votes: number;
  createdAt: LocalDateTime | null;
}

/** 출사 한 건의 베스트 포토 — 표를 넣고 빼도 이 모양 */
export interface BestPhotos {
  /** 끝난 출사만 투표 가능 */
  open: boolean;
  /** 한 사람이 고를 수 있는 사진 수 */
  maxVotes: number;
  myVotes: number[];
  canVote: boolean;
  /** 표 많은 순 */
  photos: BestPhoto[];
}

export interface BestRankingItem {
  /** 같은 표 수는 같은 순위 */
  rank: number;
  photoId: number;
  imageUrl: string;
  caption: string | null;
  votes: number;
  gatheringId: number;
  gatheringTitle: string;
  gatheringStartDateTime: LocalDateTime | null;
  memberId: number;
  memberName: string;
  memberAvatarUrl: string | null;
}

/** 월간(month 있음)·연간(month null) 순위 */
export interface BestRanking {
  year: number;
  month: number | null;
  items: BestRankingItem[];
}

// ── 스토리 ───────────────────────────────────────────────────────────

export interface GatheringStory {
  id: number;
  gatheringId: number;
  memberId: number;
  memberName: string | null;
  memberAvatarUrl: string | null;
  imageUrl: string;
  caption: string | null;
  /** 같은 출사 참여자만 남는다 */
  taggedMembers: { memberId: number; name: string | null; instagramId: string | null }[];
  createdAt: LocalDateTime | null;
}

/** 진행 중·끝난 출사의 참여자만. imageUrl은 http(s) 500자 이내 */
export interface GatheringStoryRequest {
  imageUrl: string;
  caption?: string | null;
  taggedMemberIds?: number[];
}

// ── 내 출사 기록(출사 지도·프로필 출사 기록) ──────────────────────────────

export interface OutingHistoryItem {
  id: number;
  title: string;
  location: string;
  status: GatheringStatus | string;
  startDateTime: LocalDateTime | null;
  thumbnailUrl: string | null;
  myPostCount: number;
  myPhotoCount: number;
  participantCount: number;
}

export interface OutingHistory {
  /** 참여한(PARTICIPATING) 진행 중·끝난 출사 수 */
  count: number;
  storyCount: number;
  /** "2026": 그해 함께 간 사람 수(나 제외, 같은 사람은 한 번) */
  companionCountByYear: Record<string, number>;
  items: OutingHistoryItem[];
}

// ── Instagram 공유(참여 확정 회원) ──────────────────────────────────────

export interface InstagramCandidate {
  memberId: number;
  name: string;
  avatarUrl: string | null;
  instagramId: string | null;
}

export type InstagramTemplate = 'PHOTO_ONLY' | 'PHOTO_PARTICIPANTS' | 'PHOTO_TEXT';

/** 공유 "시도"만 기록한다(실제 완료 여부는 서버가 알 수 없다) */
export interface InstagramShareRequest {
  template: InstagramTemplate;
  gatheringPostId?: number | null;
  captionText?: string | null;
  taggedMemberIds?: number[];
}

export interface InstagramShareResult {
  id: number;
  sharedAt: LocalDateTime | null;
}
