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
