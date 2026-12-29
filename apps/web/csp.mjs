/**
 * 보안 응답 머리글 한 곳 — next.config.mjs(SPA 화면)와 proxy.ts(App Router 화면)가 같이 쓴다.
 * 새 외부 스크립트·iframe(지도·결제·분석 등)을 붙이면 여기 CSP에 그 주소를 넣는다.
 */

/** App Router 화면 — Next가 인라인 스크립트를 넣어서 요청마다 새 nonce가 필요하다(proxy.ts의 matcher와 같은 목록) */
export const APP_ROUTER_PATHS = 'exhibit/.*|privacy$|terms$|account-deletion$|design-system$';

/** dev = next dev(eval로 새로고침), local = 운영 빌드를 내 컴퓨터의 http API에 붙여 볼 때
 * @param {{ nonce?: string, frameAncestors?: string, dev?: boolean, local?: boolean }} [opts] */
export function buildCsp({ nonce, frameAncestors = "'none'", dev = process.env.NODE_ENV === 'development', local = dev || process.env.LOCAL_CSP === '1' } = {}) {
  // 'wasm-unsafe-eval' = 첫 화면 사진 벽 엔진(public/wall, WebAssembly)용. 자바스크립트 eval은 여전히 막힌다. app/ 화면(nonce)은 벽을 안 써서 뺀다
  const script = ["'self'", nonce ? `'nonce-${nonce}'` : "'wasm-unsafe-eval'", dev && "'unsafe-eval' 'unsafe-inline'",
    'https://*.googletagmanager.com https://dapi.kakao.com https://*.daumcdn.net'].filter(Boolean).join(' ');
  const localhost = local ? ' http://localhost:* ws://localhost:*' : '';
  return [
    "default-src 'self'",
    `script-src ${script}`,
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
    "font-src 'self' https://cdn.jsdelivr.net data:",
    `img-src 'self' https: data: blob:${localhost}`,
    "media-src 'self' https: blob:",
    `connect-src 'self' https: data: blob:${localhost}`,
    'frame-src https://www.google.com',
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join('; ');
}

/**
 * 브라우저 권한. 카메라는 기존 화면(첫 화면 벽의 "몸으로 만지기")에서 우리 주소만 물어볼 수 있다.
 * 다른 사이트에 끼워 넣는 슬라이드쇼와 app/ 화면은 계속 막는다.
 */
export function permissions(camera) {
  return { key: 'Permissions-Policy', value: `camera=${camera}, microphone=(), geolocation=(self), payment=(), usb=()` };
}

export const COMMON_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-XSS-Protection', value: '0' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  permissions('()'),
];
