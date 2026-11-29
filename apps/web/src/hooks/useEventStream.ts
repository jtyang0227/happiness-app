import { useEffect, useRef, useState } from 'react';
import type { StreamEvent } from '@happiness/api-contract';
import { isStreamLive, onStreamLive, subscribeStream } from '../utils/eventStream';

/** 실시간 신호 받기 — enabled가 false면 구독하지 않는다(비로그인 등). handler는 매 렌더 최신 것을 쓴다. */
export function useStreamEvent(handler: (e: StreamEvent) => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeStream((e) => ref.current(e));
  }, [enabled]);
}

/** 스트림 연결 여부 — 끊긴 동안만 폴링할 때 */
export function useStreamLive() {
  const [live, setLive] = useState(isStreamLive);
  useEffect(() => onStreamLive(setLive), []);
  return live;
}
