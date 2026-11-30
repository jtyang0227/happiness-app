/**
 * 실시간 신호 — GET /api/events/stream (text/event-stream). 계획: PLANNING_realtime-sse.md
 * 스트림에는 "무엇이 바뀌었다"만 싣는다. 받은 쪽은 기존 조회 API를 다시 부른다(내용·권한은 거기서).
 */
export type BadgeKind = 'inquiry' | 'meet' | 'gathering';

export interface StreamEventMap {
  /** 연결 직후 1회 — 받으면 배지 수를 전부 다시 조회(끊긴 동안 놓친 것 회복) */
  ready: Record<string, never>;
  /** 내가 참여한 약속에 새 메시지 */
  'meet.message': { meetId: number };
  /** 배지 수가 바뀌었을 수 있음 */
  badge: { kind: BadgeKind };
}

export type StreamEventName = keyof StreamEventMap;
export type StreamEvent = { [K in StreamEventName]: { event: K; data: StreamEventMap[K] } }[StreamEventName];
