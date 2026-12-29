/**
 * 무료 서버(Render)는 15분쯤 쓰지 않으면 잠들고, 깨어나는 데 1~2분이 걸린다.
 * 예전엔 15초에 끊어서 서버가 멀쩡해도 "서버 응답이 늦어요" 오류가 화면마다 떴다(2026-12-24).
 * 잠든 동안 화면이 한꺼번에 보낸 요청은 앞단이 바로 거절해(429·502, CORS 헤더 없음) "연결 실패"로 끝나기도 한다 → wakeServer()로 깨어난 것을 확인하고 보낸다(api/apiClient).
 * 오래 기다리는 동안 왜 늦는지 알림 하나로 알려 주고, 첫 응답이 오면 거둔다.
 */
import { dismissToast, toast } from './toast';

/** 깨어나는 시간보다 넉넉하게 — 요청의 기본 제한 시간 */
export const REQUEST_TIMEOUT = 90_000;
/** 깨어나기를 기다리는 한도 — 맥 Chrome에서 91초를 넘긴 적이 있다(2026-12-24, 90초에 포기해 오류가 떴다) */
const WAKE_LIMIT = 240_000;
const NOTICE_AFTER = 6_000;
/** 이 안에 응답이 온 적이 있으면 서버는 깨어 있다 — AI 답·업로드처럼 원래 오래 걸리는 요청에는 알리지 않는다 */
const AWAKE_FOR = 10 * 60_000;

/** 다시 부르는 간격 — 3초부터 두 배씩, 최대 12초(너무 잦으면 앞단이 요청을 더 막는다) */
const RETRY_FIRST = 3_000;
const RETRY_MAX = 12_000;
const ANSWER_KEY = 'server_answered_at';

// 새로고침해도 "방금 답한 서버"인 줄 알도록 탭에 남긴다
function readLastAnswer() {
  try { return Number(sessionStorage.getItem(ANSWER_KEY)) || -Infinity; } catch { return -Infinity; }
}

function answeredNow() {
  lastAnswer = Date.now();
  try { sessionStorage.setItem(ANSWER_KEY, String(lastAnswer)); } catch { /* 저장이 막혀도 그만 */ }
}

let waiting = 0;
let lastAnswer = readLastAnswer();
let timer: ReturnType<typeof setTimeout> | undefined;
let notice: number | null = null;

function clear() {
  clearTimeout(timer);
  timer = undefined;
  if (notice !== null) dismissToast(notice);
  notice = null;
}

/** 최근에 답한 적이 있어 깨어 있다고 볼 수 있는지 */
export const serverAwake = () => Date.now() - lastAnswer <= AWAKE_FOR;

let waking: Promise<boolean> | null = null;

/**
 * 서버가 답할 때까지 가벼운 조회를 되풀이한다(여러 요청이 함께 기다린다). WAKE_LIMIT 안에 답하면 true.
 * 사전 확인(preflight)이 붙지 않도록 헤더를 더하지 않는다.
 */
export function wakeServer(url: string): Promise<boolean> {
  waking ??= poll(url).finally(() => { waking = null; });
  return waking;
}

async function poll(url: string) {
  const until = Date.now() + WAKE_LIMIT;
  let gap = RETRY_FIRST;
  while (Date.now() < until && navigator.onLine !== false) {
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(Math.min(until - Date.now(), REQUEST_TIMEOUT)) });
      if (res.ok) {
        answeredNow();
        clear();
        return true;
      }
    } catch { /* 아직 잠들어 있다 */ }
    await new Promise(done => { setTimeout(done, gap); });
    gap = Math.min(gap * 2, RETRY_MAX);
  }
  return false;
}

/** 요청 시작 — 돌려준 함수를 끝날 때 한 번 부른다(answered = 서버가 답했는지) */
export function trackRequest(): (answered: boolean) => void {
  waiting += 1;
  if (timer === undefined && notice === null && !serverAwake()) {
    timer = setTimeout(() => {
      timer = undefined;
      // 첫 화면과 사진 벽 작품은 사진만 보이는 전시라 글자를 올리지 않는다(기본 그림이 먼저 걸린다)
      if (/^\/(exhibitions\/wall\/.*)?$/.test(window.location.pathname)) return;
      notice = toast('서버가 쉬다가 깨어나는 중이에요. 1~2분 걸릴 수 있어요.', { kind: 'info', duration: WAKE_LIMIT });
    }, NOTICE_AFTER);
  }
  let done = false;
  return (answered) => {
    if (done) return;
    done = true;
    waiting -= 1;
    if (answered) answeredNow();
    if (answered || waiting === 0) clear();
  };
}
