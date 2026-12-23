import { trackEvent } from '../utils/analytics';
import { normalizeReport } from './scrub';

/**
 * 화면 오류 수집 — 외부 유료 서비스 없이 우리 BFF(/api/bff/client-errors → Vercel 로그)와,
 * 켜져 있으면 Firebase Analytics의 exception 이벤트로 보낸다. 사용자 입력·이메일·토큰은 지우고 보낸다.
 */
const MAX_PER_PAGE = 5;
const IGNORED = [/^ResizeObserver loop/, /^Script error\.?$/, /^Network Error$/];
const sent = new Set<string>();
let started = false;

function report(error: unknown, fallback = '') {
  // API 실패는 서버 로그에 이미 남고, 잠든 서버 때문에 많이 나서 뺀다
  if (error instanceof Error && (error.name === 'AxiosError' || error.name === 'AbortError')) return;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : fallback;
  if (IGNORED.some((re) => re.test(message))) return;
  const body = normalizeReport({ message, stack: error instanceof Error ? error.stack : '', path: window.location.pathname });
  if (!body || sent.has(body.message) || sent.size >= MAX_PER_PAGE) return;
  sent.add(body.message);
  navigator.sendBeacon?.('/api/bff/client-errors', new Blob([JSON.stringify(body)], { type: 'application/json' }));
  trackEvent('exception', { description: body.message.slice(0, 100), fatal: false });
}

export function startErrorReporting() {
  if (started || typeof window === 'undefined' || process.env.NODE_ENV !== 'production') return;
  started = true;
  window.addEventListener('error', (e) => { if (e.error || e.message) report(e.error, e.message); });
  window.addEventListener('unhandledrejection', (e) => report(e.reason));
}
