/**
 * 회원이 적은 링크·돌아갈 경로를 화면에 쓰기 전에 거르는 곳.
 * - safeHref: <a href>·window.open에 넣을 외부 링크 — http(s)만. `javascript:` 주소는 React 18이 경고만 하고 그대로 실행한다.
 *   스킴 없이 저장된 옛 값("mysite.com")은 https://를 붙여 연다(서버 common/safe-url.ts와 같은 규칙).
 * - isSafeInternalPath: 로그인 뒤 돌아갈 같은 사이트 경로 — "//evil.com"·"/\evil.com"(브라우저가 //로 읽음)은 다른 사이트로 간다.
 */
export function safeHref(url?: string | null): string | undefined {
  if (typeof url !== 'string') return undefined;
  const v = url.trim();
  if (!v || /[\u0000- \u007f]/.test(v)) return undefined;
  const value = /^[a-z][a-z0-9+-]*:/i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function isSafeInternalPath(path: unknown): path is string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !/[\\\u0000-\u001f\u007f]/.test(path);
}
