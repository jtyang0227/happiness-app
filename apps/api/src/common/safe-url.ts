import { AppError } from './app-error.js';

/**
 * 회원이 적는 링크(웹사이트·언론 기사·수상·신고 증거)는 화면에서 <a href>로 열린다 — http(s)만 받는다.
 * `javascript:`·`data:` 주소는 누르는 순간 우리 사이트에서 스크립트가 돈다(React 18은 경고만 하고 막지 않는다).
 * 스킴 없이 "mysite.com"처럼 적으면 https://를 붙인다 — 예전엔 우리 사이트 안의 상대 경로로 열려 깨졌다.
 * 빈 값은 null(비우기). label은 받침 없는 말로 끝낸다("웹사이트 주소", "기사 링크").
 */
export function normalizeHttpUrl(raw: unknown, label: string, max = 500): string | null {
  if (raw == null) return null;
  if (typeof raw !== 'string') throw AppError.badInput(`${label}가 올바른 주소가 아닙니다.`);
  const v = raw.trim();
  if (v === '') return null;
  // 제어 문자·공백이 섞인 주소는 브라우저가 지우고 해석해 겉보기와 다른 곳으로 갈 수 있다
  if (/[\u0000- \u007f]/.test(v)) throw AppError.badInput(`${label}에 공백이나 줄바꿈을 넣을 수 없습니다.`);
  // "mysite.com:8080"을 스킴으로 읽지 않도록 스킴에는 점을 허용하지 않는다
  const value = /^[a-z][a-z0-9+-]*:/i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`;
  let protocol: string;
  try {
    protocol = new URL(value).protocol;
  } catch {
    throw AppError.badInput(`${label}가 올바른 주소가 아닙니다.`);
  }
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw AppError.badInput(`${label}는 http:// 또는 https://로 시작하는 주소만 쓸 수 있습니다.`);
  }
  if (value.length > max) throw AppError.badInput(`${label}는 ${max}자 이하여야 합니다.`);
  return value;
}

/**
 * 저장된 값을 바꾸지 않고 "http(s)가 아닌 스킴"만 거른다 — 사진 주소처럼 상대 경로·스킴 없는 옛 값도 받아야 하는 칸.
 * 브라우저는 주소의 탭·줄바꿈·앞 공백을 지우고 읽으므로("java\tscript:") 지운 뒤 스킴을 본다.
 */
export function hasNonHttpScheme(raw: string): boolean {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(raw.replace(/[\u0000-\u0020\u007f]/g, ''));
  return m != null && !/^https?$/i.test(m[1]);
}
