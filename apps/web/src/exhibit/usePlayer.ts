import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExhibitPhoto } from './playlist';

/** 다 받아서 바로 그릴 수 있을 때 true. 깨진 사진이면 false */
export async function preload(src: string): Promise<boolean> {
  const img = new Image();
  img.src = src;
  try { await img.decode(); return true; } catch { return false; }
}

/**
 * from에서 dir 방향으로 가면서 실제로 뜨는 첫 사진의 자리. 한 바퀴 돌아도 없으면 null.
 * 지금 사진(from)은 마지막에 본다 — 다른 사진이 전부 깨졌으면 지금 사진에 머문다.
 */
export async function findPlayable(photos: ExhibitPhoto[], from: number, dir: 1 | -1, load = preload): Promise<number | null> {
  const n = photos.length;
  for (let k = 1; k <= n; k += 1) {
    const i = (((from + dir * k) % n) + n) % n;
    if (await load(photos[i].src)) return i;
  }
  return null;
}

/** 사진 순서·자동 넘김. 다음 사진을 다 받은 뒤에만 바꿔서 빈 화면이 나오지 않는다 */
export function usePlayer(photos: ExhibitPhoto[], sec: number) {
  const [current, setCurrent] = useState<ExhibitPhoto | null>(null);
  const [paused, setPaused] = useState(false);
  const photosRef = useRef(photos);
  const currentRef = useRef<ExhibitPhoto | null>(null);
  const turn = useRef(0);
  photosRef.current = photos;

  const go = useCallback(async (dir: 1 | -1) => {
    const mine = ++turn.current;
    const list = photosRef.current;
    const at = list.findIndex((p) => p.id === currentRef.current?.id);   // 목록이 바뀌어 없어졌으면 -1 → 처음부터
    const next = await findPlayable(list, at === -1 && dir === -1 ? 0 : at, dir);
    if (mine !== turn.current || next === null) return;
    currentRef.current = list[next];
    setCurrent(list[next]);
  }, []);

  useEffect(() => { void go(1); return () => { turn.current += 1; }; }, [go]);

  // 사진이 바뀐 때부터 다시 센다. 새 사진을 못 구해도(전부 깨짐) interval이라 다음 차례에 또 시도한다
  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => void go(1), sec * 1000);
    return () => clearInterval(t);
  }, [paused, sec, go, current]);

  return { current, paused, togglePause: useCallback(() => setPaused((p) => !p), []), go };
}

/** 전시 중 화면이 꺼지지 않게. 다른 창에 갔다 오면 브라우저가 풀어 버려서 다시 건다 */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (done) void lock.release();
      } catch { /* 배터리 절약 등으로 거절 — 전시는 계속된다 */ }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => { done = true; document.removeEventListener('visibilitychange', acquire); void lock?.release(); };
  }, []);
}
