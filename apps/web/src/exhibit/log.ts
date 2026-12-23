/**
 * 이 기기 재생 기록 — "어제 가게 TV가 실제로 돌았나?"에 답한다.
 * 서버로 보내지 않고 이 기기(localStorage)에만, 최근 14일. 화면 관리·서버 기록(새 표 필요)과는 다른 것.
 */
export interface Missed { id: number; title: string }
export interface DayLog {
  /** 20261223 같은 날짜 수 (order.ts dayKey) */
  day: number;
  /** 화면이 보이는 채로 전시가 돈 시간(초) */
  sec: number;
  /** 건 장면 수 */
  shown: number;
  /** 뜨지 않아 건너뛴 사진 */
  missed: Missed[];
}
export type Played = Partial<Pick<DayLog, 'sec' | 'shown' | 'missed'>>;

export const KEEP_DAYS = 14;
export const MAX_MISSED = 10;
const key = (profileName: string) => `exhibit_log_${profileName}`;

/** 그날 기록에 더한다. 최근 날짜가 앞, KEEP_DAYS일치만 남긴다 */
export function addPlayed(log: DayLog[], day: number, add: Played): DayLog[] {
  const today = log.find((d) => d.day === day) ?? { day, sec: 0, shown: 0, missed: [] };
  const missed = [...today.missed];
  for (const m of add.missed ?? []) if (missed.length < MAX_MISSED && !missed.some((x) => x.id === m.id)) missed.push(m);
  const next: DayLog = { day, sec: today.sec + (add.sec ?? 0), shown: today.shown + (add.shown ?? 0), missed };
  return [next, ...log.filter((d) => d.day !== day)].sort((a, b) => b.day - a.day).slice(0, KEEP_DAYS);
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** 저장된 글자를 기록으로. 다른 탭·옛 버전이 쓴 이상한 값은 버린다 */
export function parseLog(raw: string | null): DayLog[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.flatMap((d): DayLog[] => {
      if (!d || !/^20\d{6}$/.test(String(d.day))) return [];
      const missed = (Array.isArray(d.missed) ? d.missed : []).flatMap((m: Missed): Missed[] => (
        m && Number.isInteger(m.id) ? [{ id: m.id, title: String(m.title ?? '').slice(0, 80) }] : []
      )).slice(0, MAX_MISSED);
      return [{ day: d.day, sec: count(d.sec), shown: count(d.shown), missed }];
    }).sort((a, b) => b.day - a.day).slice(0, KEEP_DAYS);
  } catch { return []; }
}

export function readLog(profileName: string): DayLog[] {
  try { return parseLog(window.localStorage.getItem(key(profileName))); } catch { return []; }   // 저장소를 막아 둔 기기
}

export function recordPlayed(profileName: string, day: number, add: Played): void {
  try { window.localStorage.setItem(key(profileName), JSON.stringify(addPlayed(readLog(profileName), day, add))); } catch { /* 꽉 찼거나 막힘 — 전시는 계속된다 */ }
}

export function clearLog(profileName: string): void {
  try { window.localStorage.removeItem(key(profileName)); } catch { /* 막힘 */ }
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 20261223 → "12월 23일 (수)" */
export function dayLabel(day: number): string {
  const month = Math.floor(day / 100) % 100;
  const date = day % 100;
  return `${month}월 ${date}일 (${WEEKDAYS[new Date(Math.floor(day / 10000), month - 1, date).getDay()]})`;
}

/** 4210 → "1시간 10분". 1분이 안 되면 "1분 미만" */
export function durationLabel(sec: number): string {
  const minutes = Math.floor(sec / 60);
  if (minutes < 1) return '1분 미만';
  const hours = Math.floor(minutes / 60);
  return [hours > 0 ? `${hours}시간` : '', minutes % 60 > 0 ? `${minutes % 60}분` : ''].filter(Boolean).join(' ');
}
