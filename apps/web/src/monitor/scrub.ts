import { sanitizePath } from '../utils/analytics';

/** 오류 글에서 개인정보·비밀 링크를 지운다 — 브라우저에서 한 번, 서버에서 한 번 더 */
export function scrub(text: string, max: number): string {
  return text
    .replace(/https?:\/\/[^\s)'"]+/g, (url) => {
      const m = /^(https?:\/\/[^/?#]+)([^?#:]*)[^:\s]*((?::\d+){0,2})/.exec(url);
      return m ? m[1] + sanitizePath(m[2]) + m[3] : '[주소]';
    })
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[이메일]')
    .replace(/\b01\d[- ]?\d{3,4}[- ]?\d{4}\b/g, '[전화]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[토큰]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[토큰]')
    .slice(0, max);
}

export interface ClientErrorReport { message: string; stack: string; path: string }

/** 모르는 입력을 정해진 모양으로. 쓸 내용이 없으면 null */
export function normalizeReport(input: unknown): ClientErrorReport | null {
  if (typeof input !== 'object' || input === null) return null;
  const { message, stack, path } = input as Record<string, unknown>;
  if (typeof message !== 'string' || !message.trim()) return null;
  return {
    message: scrub(message, 300),
    stack: typeof stack === 'string' ? scrub(stack, 2000) : '',
    path: typeof path === 'string' ? scrub(sanitizePath(path), 200) : '',
  };
}
