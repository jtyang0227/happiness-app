import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from './csp.mjs';

/**
 * App Router 화면에만 요청마다 새 nonce를 넣은 CSP를 붙인다. Next는 요청 머리글의 CSP에서 nonce를 읽어 자기 스크립트에 단다.
 * 기존 SPA 화면은 인라인 스크립트가 없어 next.config.mjs의 고정 CSP를 그대로 쓴다.
 */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({ nonce });
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('X-Frame-Options', 'DENY');
  return res;
}

// csp.mjs의 APP_ROUTER_PATHS와 같은 목록 — matcher는 빌드 때 읽혀서 글자로 직접 적어야 한다
export const config = { matcher: ['/exhibit/:path*', '/privacy', '/terms', '/account-deletion', '/design-system'] };
