// 모임 속 도우미 "해피" — PLANNING_gathering-helper.md. 모두 로그인 필요, 래퍼 없음.

/** GET /gatherings/{id}/helper/nudge — 모임장만(403). 보내기 전 확인용 */
export interface HelperNudgePreview {
  canSend: boolean;
  alreadySent: boolean;
  /** 이미 보낸 알림 수(보낸 적 없으면 0) */
  sentCount: number;
  /** 지금 보내면 받을 사람 수(팔로워 ∪ 지난 모임 참여자 − 응답자 − 차단, 최대 200) */
  recipientCount: number;
  /** 보낼 문구 그대로 */
  message: string;
  /** 못 보내는 이유(보낼 수 있으면 null) */
  reason: string | null;
}

/** POST /gatherings/{id}/helper/nudge — 모집 중·정원 안 찬 모임만(400), 모임당 한 번(409) */
export interface HelperNudgeResult {
  sent: number;
}

export interface HelperAskRequest {
  /** 2~200자(아니면 400) */
  question: string;
}

/** POST /gatherings/{id}/helper/ask — 10분 10번(429). 저장하지 않는다 */
export interface HelperAskResult {
  answer: string;
  /** RULE = 모임 정보 그대로, AI = 모임 정보만 보고 쓴 문장, NONE = 모름 */
  source: 'RULE' | 'AI' | 'NONE';
  /** NONE일 때 해피에게 맡긴 모임이면 질문을 모임장에게 넘겼는지 */
  forwarded?: boolean;
}

/** 참여자가 모임장에게 보내는 짧은 신호. LATE = 조금 늦어요(시작 36시간 전~끝), NEXT = 다음에도 갈래요(끝난 뒤) */
export type HelperSignalKind = 'LATE' | 'NEXT';

export interface HelperSignalRequest {
  kind: HelperSignalKind;
}

/**
 * GET /gatherings/{id}/helper/signals · POST /gatherings/{id}/helper/signal 응답.
 * 이름은 모임장에게만(다른 사람은 빈 배열). 참여자만 보낼 수 있고(403), 종류마다 한 번(다시 눌러도 그대로).
 */
export interface HelperSignals {
  lateCount: number;
  nextCount: number;
  lateNames: string[];
  nextNames: string[];
  myLate: boolean;
  myNext: boolean;
}

/** 카톡 단톡방·메일에 붙일 문구 종류. RECRUIT 모집 공지 · INFO 일정 안내 · LIVE 진행 중 · WRAP 끝난 뒤 */
export type HelperShareKind = 'RECRUIT' | 'INFO' | 'LIVE' | 'WRAP';

export interface HelperShareRequest {
  /** 없거나 지금 못 쓰는 종류면 지금 가장 맞는 것 */
  kind?: HelperShareKind;
  /** true면 AI가 같은 사실로 문장만 다듬는다(키 없음·실패·사실 누락이면 규칙 문구). 10분 10번(429) */
  polish?: boolean;
}

/** POST /gatherings/{id}/helper/share — 로그인 필요. 공개된 모임 정보만, 참여자 이름 없음 */
export interface HelperShareResult {
  kind: HelperShareKind;
  /** 지금 고를 수 있는 종류(앞이 지금 가장 맞는 것) */
  kinds: { kind: HelperShareKind; label: string }[];
  /** 메일 제목 */
  subject: string;
  /** 붙여 넣을 본문(끝에 모임 링크) */
  text: string;
  link: string;
  source: 'RULE' | 'AI';
}

// ── 다음 출사 날짜 투표 (DESIGN_PROMPT_next-outing-date-vote.md) — 이 모임 참여자·모임장만(403) ──

export type DateAvailability = 'AVAILABLE' | 'UNAVAILABLE';

export interface DatePollOption {
  id: number;
  /** 한국 시간 벽시계 "yyyy-MM-ddTHH:mm:ss" */
  startsAt: string;
  available: number;
  unavailable: number;
  /** 내 응답(안 했으면 null) */
  mine: DateAvailability | null;
}

/** GET·PUT /gatherings/{id}/date-poll, POST …/vote 응답. 누가 골랐는지는 없고 수만 */
export interface DatePoll {
  exists: boolean;
  options: DatePollOption[];
  closesAt: string | null;
  closed: boolean;
  /** 이 모임 참여자 수(모임장 포함) */
  memberCount: number;
  /** 물어볼 사람 수 — 모임장을 뺀 참여자 */
  askCount: number;
  respondedCount: number;
  isCreator: boolean;
  canVote: boolean;
  /** 모임장 + 끝난 모임 + 아직 없음 */
  canCreate: boolean;
  /** 가능이 가장 많은 후보(같으면 빠른 날), 아무도 없으면 null */
  bestOptionId: number | null;
  /** 이 투표로 이미 연 다음 모임(모임장에게만) */
  openedGatheringId: number | null;
}

/** PUT — 모임장만, 끝난 모임만(400), 응답이 생기면 409. 후보 2~4개, 마감은 가장 빠른 후보보다 앞(없으면 사흘 뒤 밤 9시). [] = 지우기 */
export interface DatePollRequest {
  options: string[];
  closesAt?: string;
}

/** POST …/vote — 참여자만, 마감 뒤 400 */
export interface DatePollVoteRequest {
  optionId: number;
  availability: DateAvailability;
}

/** POST …/open — 모임장이 그 날로 새 모임을 만든 뒤. 그 날 가능한 사람에게 먼저 알림, 투표 하나에 한 번(409) */
export interface DatePollOpenRequest {
  optionId: number;
  gatheringId: number;
}
export interface DatePollOpenResult {
  notified: number;
  gatheringId: number;
}
