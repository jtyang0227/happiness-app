/**
 * 다음 출사 날짜 투표 — 날짜 글자·후보 제안 규칙(DESIGN_PROMPT_next-outing-date-vote.md).
 * 서버 시각은 한국 시간 벽시계 "yyyy-MM-ddTHH:mm:ss"라 시간대 변환 없이 글자 그대로 읽는다.
 */
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

type Parts = { y: number; mo: number; d: number; h: number; mi: number };

function parts(s: string): Parts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || '');
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date(로컬) → "yyyy-MM-ddTHH:mm" (datetime-local 입력값) */
export function toInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDate(s: string): Date | null {
  const p = parts(s);
  return p ? new Date(p.y, p.mo - 1, p.d, p.h, p.mi) : null;
}

/** "12월 27일(토)" */
export function dayLabel(s: string): string {
  const d = toDate(s);
  return d ? `${d.getMonth() + 1}월 ${d.getDate()}일(${WEEKDAYS[d.getDay()]})` : '';
}

/** "오후 5시" · "오전 10시 30분" · 밤 9시 이후는 "밤 9시" */
export function timeLabel(s: string): string {
  const p = parts(s);
  if (!p) return '';
  const half = p.h < 12 ? '오전' : p.h >= 21 ? '밤' : '오후';
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${half} ${h12}시${p.mi ? ` ${p.mi}분` : ''}`;
}

/** 마감 표기 "12월 20일 밤 9시" */
export function closesLabel(s: string): string {
  const d = toDate(s);
  return d ? `${d.getMonth() + 1}월 ${d.getDate()}일 ${timeLabel(s)}` : '';
}

/**
 * 후보 제안 — 지난 모임과 같은 요일·시각으로, 지금부터 5일 뒤 이후 첫 날부터 한 주씩 3개.
 * 모임장은 고칠 수 있다(제안일 뿐)
 */
export function suggestOptions(lastStart: string, now: Date, count = 3): string[] {
  const last = toDate(lastStart);
  const hour = last ? last.getHours() : 10;
  const minute = last ? last.getMinutes() : 0;
  const weekday = last ? last.getDay() : 6;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5, hour, minute);
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(toInput(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i * 7, hour, minute)));
  }
  return out;
}

/** 마감 기본값 — 서버와 같은 규칙: 사흘 뒤 밤 9시, 가장 빠른 후보보다 늦으면 그 하루 전 밤 9시 */
export function defaultClosesAt(firstOption: string, now: Date): string {
  const first = toDate(firstOption);
  const three = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 21, 0);
  if (!first || three < first) return toInput(three);
  return toInput(new Date(first.getFullYear(), first.getMonth(), first.getDate() - 1, 21, 0));
}

/** 후보·마감 검사 — 서버와 같은 규칙(빈 칸은 빼고 본다). 문제가 없으면 null */
export function checkOptions(options: string[], closesAt: string, now: Date): string | null {
  const list = Array.from(new Set(options.filter(Boolean))).sort();
  if (list.length < 2 || list.length > 4) return '날짜 후보는 서로 다른 2~4개로 정해 주세요.';
  const close = toDate(closesAt);
  if (!close) return '마감을 정해 주세요.';
  if (close <= now) return '마감은 지금보다 뒤로 정해 주세요.';
  const first = toDate(list[0]);
  if (first && first <= close) return '마감은 가장 빠른 후보 날짜보다 앞서야 해요.';
  return null;
}

/** 새 모임 폼 — 고른 날로 시작·끝(지난 모임 길이 그대로)·모집 마감(전날 밤 9시, 지났으면 비움) */
export function formTimesFor(option: string, lastStart: string, lastEnd: string, now: Date) {
  const start = toDate(option);
  const ls = toDate(lastStart);
  const le = toDate(lastEnd);
  if (!start) return null;
  const length = ls && le && le > ls ? le.getTime() - ls.getTime() : 3 * 3600_000;
  const end = new Date(start.getTime() + length);
  const recruit = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 21, 0);
  return {
    startDateTime: toInput(start),
    endDateTime: toInput(end),
    recruitmentEndDateTime: recruit > now ? toInput(recruit) : '',
  };
}
