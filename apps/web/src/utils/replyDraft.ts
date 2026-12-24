/** 핀 답장 초안 — 회원이 채울 칸 "[… 적어 주세요]"과 메일 주소 만들기 */
const BLANK = /\[[^[\]\n]*적어 주세요\]/g;

/** 아직 채우지 않은 칸의 자리 [시작, 끝] */
export function findBlanks(text: string): [number, number][] {
  return [...text.matchAll(BLANK)].map(m => [m.index!, m.index! + m[0].length]);
}

/** 커서 뒤의 다음 빈칸, 없으면 처음부터 */
export function nextBlank(text: string, cursor: number): [number, number] | null {
  const all = findBlanks(text);
  return all.find(([start]) => start >= cursor) ?? all[0] ?? null;
}

/** 메일 앱 주소. 메일 본문 줄바꿈은 CRLF(RFC 6068), 받는 주소의 특수문자가 참조·본문을 덧붙이지 못하게 인코딩 */
export function mailtoHref(to: string, subject: string, body: string): string {
  const address = encodeURIComponent(to.trim()).replace(/%40/g, '@');
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
}
