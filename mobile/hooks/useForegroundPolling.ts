import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * 앱이 앞에 있을 때만 주기 조회 — 백그라운드로 가면 멈추고, 돌아오면 바로 한 번 부른 뒤 다시 시작한다.
 * (PLANNING_realtime-sse.md S3 — 모바일은 RN 0.72 fetch가 스트림을 못 읽어 폴링 유지, 2026-11-29 사용자 결정)
 * 마운트 때도 한 번 부른다. fn은 매 렌더 최신 것을 쓴다.
 */
export function useForegroundPolling(fn: () => void, intervalMs: number, deps: unknown[] = []) {
  const ref = useRef(fn);
  ref.current = fn;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      ref.current();
      timer = setInterval(() => ref.current(), intervalMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState !== 'background') start();
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? start() : stop()));
    return () => { stop(); sub.remove(); };
  }, [intervalMs, ...deps]);
}
