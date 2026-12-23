import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Frame } from './frames';
import type { ExhibitPhoto } from './playlist';
import { serverNow, syncClock } from './clock';
import { recordPlayed, type Played } from './log';
import { dayKey } from './order';
import { photoUrl } from './store';

async function decodes(url: string): Promise<boolean> {
  const img = new Image();
  img.src = url;
  try { await img.decode(); return true; } catch { return false; }
}

/** 다 받아서 바로 그릴 수 있을 때 그 주소(저장해 둔 사진이면 저장본). 깨진 사진이면 null */
export async function preload(src: string): Promise<string | null> {
  const url = await photoUrl(src);
  if (await decodes(url)) return url;
  return url !== src && await decodes(src) ? src : null;
}

/**
 * from에서 dir 방향으로 가면서 실제로 뜨는 첫 장. 한 바퀴 돌아도 없으면 null.
 * 지금 장(from)은 마지막에 본다 — 다른 사진이 전부 깨졌으면 지금 사진에 머문다.
 * 두 장 묶음에서 한 장만 깨졌으면 남은 한 장을 건다. 이름 장(사진 없음)은 늘 뜬다. 뜨지 않은 사진은 onMiss로 알린다.
 */
export async function findPlayable(frames: Frame[], from: number, dir: 1 | -1, load = preload, onMiss?: (photo: ExhibitPhoto) => void): Promise<Frame | null> {
  const n = frames.length;
  for (let k = 1; k <= n; k += 1) {
    const frame = frames[(((from + dir * k) % n) + n) % n];
    if (frame.photos.length === 0) return frame;
    const srcs = await Promise.all(frame.photos.map((p) => load(p.src)));
    frame.photos.forEach((p, i) => { if (srcs[i] === null) onMiss?.(p); });
    const photos = frame.photos.flatMap((p, i) => (srcs[i] === null ? [] : [{ ...p, src: srcs[i] as string }]));
    if (photos.length > 0) return { ...frame, photos };
  }
  return null;
}

/** 같이 넘기기 — 지금 몇 번째 사진 차례인가. 같은 시계를 보는 화면은 모두 같은 답을 얻는다 */
export const turnAt = (now: number, sec: number, count: number) => Math.floor(now / (sec * 1000)) % count;

/** 걸 차례·자동 넘김. 다음 사진을 다 받은 뒤에만 바꿔서 빈 화면이 나오지 않는다. listKey가 바뀌면(시간표) 바로 새 목록으로 */
export function usePlayer(frames: Frame[], sec: number, sync: boolean, listKey: string, onMiss?: (photo: ExhibitPhoto) => void) {
  const [current, setCurrent] = useState<Frame | null>(null);
  const [paused, setPaused] = useState(false);
  const framesRef = useRef(frames);
  const currentRef = useRef<Frame | null>(null);
  const turn = useRef(0);
  const onMissRef = useRef(onMiss);
  framesRef.current = frames;
  onMissRef.current = onMiss;

  const move = useCallback(async (from: number, dir: 1 | -1) => {
    const mine = ++turn.current;
    const next = await findPlayable(framesRef.current, from, dir, preload, (p) => onMissRef.current?.(p));
    if (mine !== turn.current || next === null) return;
    currentRef.current = next;
    setCurrent(next);
  }, []);

  const go = useCallback((dir: 1 | -1) => {
    const at = framesRef.current.findIndex((p) => p.id === currentRef.current?.id);   // 목록이 바뀌어 없어졌으면 -1 → 처음부터
    return move(at === -1 && dir === -1 ? 0 : at, dir);
  }, [move]);

  useEffect(() => {
    if (!sync) void go(1);
    return () => { turn.current += 1; };
  }, [go, sync, listKey]);

  // 사진이 바뀐 때부터 다시 센다. 새 사진을 못 구해도(전부 깨짐) interval이라 다음 차례에 또 시도한다
  useEffect(() => {
    if (paused || sync) return undefined;
    const t = setInterval(() => void go(1), sec * 1000);
    return () => clearInterval(t);
  }, [paused, sync, sec, go, current]);

  // 같이 넘기기 — 시계가 정한 사진으로. 손으로 넘겼어도 다음 차례에 다시 맞는다
  useEffect(() => {
    if (paused || !sync) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const step = sec * 1000;
    const tick = async () => {
      const list = framesRef.current;
      if (list.length > 0) {
        const at = turnAt(serverNow(), sec, list.length);
        await move(at - 1, 1);
        list[(at + 1) % list.length].photos.forEach((p) => void preload(p.src));   // 다음 차례에 화면마다 늦지 않게 미리 받는다
      }
      if (!stopped) timer = setTimeout(tick, step - (serverNow() % step) + 20);
    };
    void syncClock().then(() => { if (!stopped) void tick(); });
    return () => { stopped = true; clearTimeout(timer); };
  }, [paused, sync, sec, move, listKey]);

  return { current, paused, togglePause: useCallback(() => setPaused((p) => !p), []), go };
}

const LOG_EVERY_MS = 15_000;

/**
 * 이 기기 재생 기록(log.ts) — 장면이 바뀐 횟수와 튼 시간을 모았다가 15초마다 적는다. 화면이 가려진 동안은 시간을 세지 않는다.
 * shown은 장면이 걸릴 때, miss는 사진이 뜨지 않았을 때(usePlayer의 onMiss) 부른다.
 */
export function usePlayLog(profileName: string) {
  const pending = useRef<Required<Played>>({ sec: 0, shown: 0, missed: [] });

  useEffect(() => {
    let last = Date.now();
    const flush = () => {
      const now = Date.now();
      // 기기가 잠들었다 깨면 한 번에 긴 시간이 지나 있다 — 그 시간은 세지 않는다
      if (document.visibilityState === 'visible') pending.current.sec += Math.round(Math.min(now - last, 2 * LOG_EVERY_MS) / 1000);
      last = now;
      const add = pending.current;
      if (add.sec === 0 && add.shown === 0 && add.missed.length === 0) return;
      pending.current = { sec: 0, shown: 0, missed: [] };
      recordPlayed(profileName, dayKey(new Date(serverNow())), add);
    };
    const t = setInterval(flush, LOG_EVERY_MS);
    window.addEventListener('pagehide', flush);
    return () => { clearInterval(t); window.removeEventListener('pagehide', flush); flush(); };
  }, [profileName]);

  // 늘 같은 함수 — 이걸 보는 effect가 그릴 때마다 다시 돌지 않게
  return useMemo(() => ({
    shown: () => { pending.current.shown += 1; },
    miss: (photo: ExhibitPhoto) => { pending.current.missed.push({ id: photo.id, title: photo.title }); },
  }), []);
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
