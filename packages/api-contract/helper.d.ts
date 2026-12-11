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
