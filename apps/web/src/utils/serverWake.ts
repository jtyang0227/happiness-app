/**
 * 무료 서버(Render)는 15분쯤 쓰지 않으면 잠들고, 깨어나는 데 1분 안팎이 걸린다. 그동안 요청은 끊기지 않고 기다린다.
 * 예전엔 15초에 끊어서 서버가 멀쩡해도 "서버 응답이 늦어요" 오류가 화면마다 떴다(2026-12-24).
 * 오래 기다리는 동안 왜 늦는지 알림 하나로 알려 주고, 첫 응답이 오면 거둔다.
 */
import { dismissToast, toast } from './toast';

/** 깨어나는 시간보다 넉넉하게 — 요청의 기본 제한 시간 */
export const REQUEST_TIMEOUT = 90_000;
const NOTICE_AFTER = 6_000;
/** 이 안에 응답이 온 적이 있으면 서버는 깨어 있다 — AI 답·업로드처럼 원래 오래 걸리는 요청에는 알리지 않는다 */
const AWAKE_FOR = 10 * 60_000;

let waiting = 0;
let lastAnswer = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;
let notice: number | null = null;

function clear() {
  clearTimeout(timer);
  timer = undefined;
  if (notice !== null) dismissToast(notice);
  notice = null;
}

/** 요청 시작 — 돌려준 함수를 끝날 때 한 번 부른다(answered = 서버가 답했는지) */
export function trackRequest(): (answered: boolean) => void {
  waiting += 1;
  if (timer === undefined && notice === null && Date.now() - lastAnswer > AWAKE_FOR) {
    timer = setTimeout(() => {
      timer = undefined;
      // 첫 화면은 사진만 보이는 전시라 글자를 올리지 않는다(기본 그림이 먼저 걸린다)
      if (window.location.pathname === '/') return;
      notice = toast('서버가 쉬다가 깨어나는 중이에요. 1분쯤 걸릴 수 있어요.', { kind: 'info', duration: REQUEST_TIMEOUT });
    }, NOTICE_AFTER);
  }
  let done = false;
  return (answered) => {
    if (done) return;
    done = true;
    waiting -= 1;
    if (answered) lastAnswer = Date.now();
    if (answered || waiting === 0) clear();
  };
}
