/**
 * Google 로그인(Authorization Code) — 화면 이동만 여기서, 코드 → 토큰 교환은 서버(POST /auth/oauth/google).
 * state: 다른 사이트가 만든 code를 내 브라우저에 붙이는 로그인 CSRF를 막는다(이 탭 sessionStorage에만).
 */
import { isSafeInternalPath } from './safeUrl';

const STATE_KEY = 'google_oauth_state';
const RETURN_KEY = 'google_oauth_return';

/** 빌드에 클라이언트 ID가 들어 있을 때만(.env의 자리표시 값은 없는 것으로) */
export function googleClientId(): string {
  const id = (process.env.REACT_APP_GOOGLE_CLIENT_ID || '').trim();
  return id && !id.startsWith('YOUR_') ? id : '';
}

export function googleRedirectUri(): string {
  return (process.env.REACT_APP_GOOGLE_REDIRECT_URI || '').trim() || `${window.location.origin}/oauth/google/callback`;
}

function randomState(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

export function buildGoogleAuthUrl(state: string, clientId = googleClientId(), redirectUri = googleRedirectUri()): string {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account', // 여러 구글 계정 중 고르게(공용 PC에서 남의 계정으로 바로 들어가지 않게)
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
}

/** API 서버 health 주소 — REACT_APP_API_URL(…/api)에서 /api를 뗀 곳의 /actuator/health */
export function apiHealthUrl(apiUrl = process.env.REACT_APP_API_URL || ''): string {
  const origin = apiUrl.trim().replace(/\/+$/, '').replace(/\/api$/, '');
  return origin ? `${origin}/actuator/health` : '';
}

/**
 * 무료 서버(Render)는 15분 동안 요청이 없으면 잠들고, 깨는 데 30~60초 걸린다. 구글 화면에 가 있는 동안 미리 깨워 두면
 * 돌아왔을 때 코드 교환이 바로 끝난다. 응답은 안 본다(no-cors), 페이지를 떠나도 요청은 나간다(keepalive).
 */
function wakeApi() {
  const url = apiHealthUrl();
  if (!url) return;
  try { fetch(url, { mode: 'no-cors', keepalive: true, cache: 'no-store' }).catch(() => {}); } catch { /* 깨우기는 실패해도 그만 */ }
}

/** 로그인 버튼 → 구글 화면으로. returnPath는 끝나고 돌아갈 같은 사이트 경로. */
export function startGoogleLogin(returnPath = '/explore'): boolean {
  const id = googleClientId();
  if (!id) return false;
  const state = randomState();
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(RETURN_KEY, returnPath);
  wakeApi();
  window.location.href = buildGoogleAuthUrl(state, id);
  return true;
}

/** 콜백에서 한 번만: state가 맞는지 보고 저장값을 지운다. 돌아갈 경로를 함께 돌려준다. */
export function consumeGoogleState(received: string | null): { ok: boolean; returnPath: string } {
  const saved = sessionStorage.getItem(STATE_KEY);
  const back = sessionStorage.getItem(RETURN_KEY) || '/explore';
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  const returnPath = isSafeInternalPath(back) ? back : '/explore';
  return { ok: !!saved && !!received && saved === received, returnPath };
}
