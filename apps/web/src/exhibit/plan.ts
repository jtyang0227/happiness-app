/** 시간표 — 요일·시간마다 무엇을 걸지. 전부 주소에 담긴다 (PLANNING_exhibit-screens.md A) */

/** 작업 번호, 모든 사진, 화면 끄기 */
export type Show = number | 'all' | 'off';
export interface Slot {
  /** 1=월 … 7=일. 자정을 넘기면 시작한 날 기준 */
  days: number[];
  /** 'HH:MM' */
  from: string;
  to: string;
  show: Show;
}

export const MAX_SLOTS = 8;
const SLOT = /^([1-7]{1,7})-([01]\d|2[0-3])([0-5]\d)-([01]\d|2[0-3])([0-5]\d)-(all|off|[1-9]\d{0,14})$/;

export function parseShow(raw: string): Show {
  return raw === 'all' || raw === 'off' ? raw : Number(raw);
}

export function parsePlan(raw: string | undefined): Slot[] {
  if (!raw) return [];
  return raw.split('.').flatMap((part): Slot[] => {
    const m = SLOT.exec(part);
    if (!m) return [];
    return [{ days: [...new Set(m[1])].map(Number).sort(), from: `${m[2]}:${m[3]}`, to: `${m[4]}:${m[5]}`, show: parseShow(m[6]) }];
  }).slice(0, MAX_SLOTS);
}

/** 요일을 하나도 안 고른 줄은 뺀다 */
export function formatPlan(plan: Slot[]): string {
  return plan.filter((s) => s.days.length > 0)
    .map((s) => [s.days.join(''), s.from.replace(':', ''), s.to.replace(':', ''), s.show].join('-')).join('.');
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** 지금 걸 것. 위에 있는 줄이 먼저, 맞는 줄이 없으면 base */
export function showAt<B>(plan: Slot[], base: B, now: Date): Show | B {
  const today = now.getDay() || 7;
  const yesterday = today === 1 ? 7 : today - 1;
  const t = now.getHours() * 60 + now.getMinutes();
  const hit = plan.find((s) => {
    const from = minutes(s.from);
    const to = minutes(s.to);
    if (from < to) return s.days.includes(today) && t >= from && t < to;
    return (s.days.includes(today) && t >= from) || (s.days.includes(yesterday) && t < to);
  });
  return hit ? hit.show : base;
}
