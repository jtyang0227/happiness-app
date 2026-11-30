/**
 * 실시간 신호 스트림 — GET /api/events/stream (PLANNING_realtime-sse.md S2)
 *
 * - EventSource는 Authorization 헤더를 못 보내고 access token은 메모리에만 있어서 fetch 스트림으로 직접 읽는다
 *   (토큰을 URL에 싣지 않는다 — 접속 기록·리퍼러 노출).
 * - 구독자가 있고 로그인돼 있을 때만 탭당 1개 연결. 탭이 숨겨지면 닫고, 다시 보이면 연결.
 * - 서버는 신호만 보낸다 → 받는 쪽은 기존 조회 API를 다시 부른다. 연결되면 `ready`가 오고, 5분마다 같은 `ready`를
 *   로컬로 한 번 더 흘려 다른 프로세스(배치)에서 생긴 변화를 메운다.
 * - 운영 API가 아직 Spring이면 경로가 없어 404 → 연결 안 됨 상태로 남고, 화면은 지금처럼 폴링한다.
 */
import type { StreamEvent } from '@happiness/api-contract';
import apiClient, { getDeviceId, refreshAccessToken } from '../api/apiClient';
import useAuthStore, { getAuthStore } from '../store/authStore';

type Listener = (e: StreamEvent) => void;

const RESYNC_MS = 5 * 60_000;
const MAX_BACKOFF_MS = 60_000;

const listeners = new Set<Listener>();
const liveListeners = new Set<(live: boolean) => void>();
let live = false;
let running = false;
let abort: AbortController | null = null;
let wake: (() => void) | null = null;
let resyncTimer: ReturnType<typeof setInterval> | null = null;

function setLive(v: boolean) {
  if (live === v) return;
  live = v;
  if (resyncTimer) { clearInterval(resyncTimer); resyncTimer = null; }
  if (v) resyncTimer = setInterval(() => dispatch({ event: 'ready', data: {} }), RESYNC_MS);
  liveListeners.forEach((l) => l(v));
}

function dispatch(e: StreamEvent) {
  listeners.forEach((l) => {
    try { l(e); } catch { /* 화면 쪽 오류가 스트림을 끊지 않게 */ }
  });
}

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
const shouldRun = () => listeners.size > 0 && visible() && !!getAuthStore().refreshToken;

/** 조건(토큰·탭 표시·구독자)이 바뀔 때까지 또는 ms 동안 기다린다 */
function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); if (wake === done) wake = null; resolve(); }
    wake = done;
  });
}

function nudge() {
  if (abort && !shouldRun()) abort.abort();
  wake?.();
  if (!running && shouldRun()) void loop();
}

async function readStream(res: Response) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n');
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let event = 'message';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) continue; // ping(주석)·retry 줄
      let parsed: unknown;
      try { parsed = JSON.parse(data); } catch { continue; }
      if (event === 'ready') setLive(true);
      dispatch({ event, data: parsed } as StreamEvent);
    }
  }
}

async function loop() {
  running = true;
  let backoff = 1000;
  let justRefreshed = false; // 새 토큰으로도 401이면 재발급을 반복하지 않고 쉬었다 다시
  try {
    while (shouldRun()) {
      let token = getAuthStore().accessToken;
      if (!token) {
        // 새로고침 직후엔 access token이 없다 — 재발급(다른 API 호출이 이미 하고 있으면 그 결과를 같이 받음)
        try { token = await refreshAccessToken(); } catch { return; }
      }
      abort = new AbortController();
      const startedAt = Date.now();
      try {
        const res = await fetch(`${apiClient.defaults.baseURL}/events/stream`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream', 'X-Device-Id': getDeviceId() },
          signal: abort.signal,
          cache: 'no-store',
        });
        if (res.status === 401 && !justRefreshed) {
          justRefreshed = true;
          try { await refreshAccessToken(); continue; } catch { return; }
        }
        justRefreshed = false;
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
        await readStream(res); // 서버가 닫음(토큰 만료·재배포) → 다시 연결
      } catch {
        /* 네트워크 오류·중단·경로 없음(404) */
      } finally {
        abort = null;
        setLive(false);
      }
      if (!shouldRun()) break;
      // 오래 붙어 있다 끊긴 것(토큰 만료 등)이면 곧바로, 바로 실패하면 점점 늘려서
      backoff = Date.now() - startedAt > 30_000 ? 1000 : Math.min(backoff * 2, MAX_BACKOFF_MS);
      await sleep(backoff);
      justRefreshed = false;
    }
  } finally {
    running = false;
    setLive(false);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', nudge);
  useAuthStore.subscribe((s, prev) => { if (s.refreshToken !== prev.refreshToken) nudge(); });
}

/** 신호 구독 — 반환한 함수로 해제. 첫 구독자가 생기면 연결한다. */
export function subscribeStream(listener: Listener): () => void {
  listeners.add(listener);
  nudge();
  return () => { listeners.delete(listener); nudge(); };
}

/** 스트림이 살아 있는지(ready를 받은 뒤) — 화면은 false일 때만 폴링한다 */
export function onStreamLive(cb: (live: boolean) => void): () => void {
  liveListeners.add(cb);
  return () => { liveListeners.delete(cb); };
}

export const isStreamLive = () => live;
