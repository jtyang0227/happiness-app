/**
 * 로그에서 비밀값과 개인정보를 지운다. 파일에서 읽은 직후, 다른 코드가 보기 전에 한 번 거친다.
 * 애매하면 지운다 — 분석이 조금 어려워지는 편이 새는 것보다 낫다.
 */
const RULES: readonly (readonly [RegExp, string])[] = [
  // 색상 코드와 제어 문자(터미널·보고서 조작 방지). 탭은 남긴다
  [/\u001b\[[0-9;]*[A-Za-z]/g, ''],
  [/[\u0000-\u0008\u000a-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' '],
  // postgres://user:pass@host, rediss://…
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]*@[^\s'")]+/gi, '[접속 주소]'],
  [/(\/(?:proof|b)\/)[^\s/?#'")]+/g, '$1[토큰]'],
  [/(https?:\/\/[^\s?#'")]+)[?#][^\s'")]*/g, '$1'],
  [/(\/[\w./-]+)\?[^\s'")]+/g, '$1'],
  [/\b(?:Bearer|Basic)\s+[\w.~+/=-]+/gi, '[토큰]'],
  [/\beyJ[\w-]+(?:\.[\w-]+){1,2}/g, '[토큰]'],
  [/\$2[aby]\$\d\d\$[./A-Za-z0-9]+/g, '[해시]'],
  [/-----BEGIN [^-]+-----.*?(?:-----END [^-]+-----|$)/g, '[개인키]'],
  // password=…, "apiKey": "…", JWT_SECRET: …
  [/(["']?[\w-]*(?:password|passwd|pwd|secret|token|api[_-]?key|service[_-]?role|authorization|cookie|비밀번호)[\w-]*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;)}]+)/gi, '$1[비밀값]'],
  // PostgreSQL 제약 오류의 실제 값: Key (email)=(…)
  [/(Key \([^)]*\)=\()[^)]*\)/g, '$1[값])'],
  [/(\b(?:name|nickname|address|이름|주소)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;)}]+)/gi, '$1[개인정보]'],
  [/[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/g, '[이메일]'],
  [/(?<!\d)(?:\+82[-.\s]?0?|0)\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g, '[전화]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]'],
  [/(?<![\w:])(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{0,4}(?![\w:])/gi, '[IP]'],
  [/(\b(?:member|user|sender|receiver|회원)[_ ]?(?:id)?\s*[:=]\s*)\d+/gi, '$1[회원]'],
  [/\b(?:(?:sk|pk|rk|gh[opsu]|github_pat|sb_secret|re)[-_]|AIza|AKIA)[\w-]{16,}/g, '[토큰]'],
  [/\b[\w-]{32,}\b/g, '[토큰]'],
];

export const MAX_LINE = 2000;

export function mask(line: string): string {
  // 길이를 먼저 자르면 비밀값이 반만 남아 규칙에 안 걸릴 수 있다. 넉넉히 자르고, 가린 뒤 다시 자른다
  let out = line.slice(0, MAX_LINE * 4);
  for (const [pattern, to] of RULES) out = out.replace(pattern, to);
  return out.trim().slice(0, MAX_LINE);
}
