/**
 * 출사 종이(D) · 출사 한 롤(F) 공용 규칙 — DESIGN_PROMPT_outing-paper-roll.md.
 * 모임 시각은 한국 시간 벽시계 문자열('YYYY-MM-DDTHH:mm:ss')이라 날짜 비교는 앞 10자로 한다.
 */

export type Stamp = { key: string; label: string; d: string };

/** 도장 6종 — 44×44 선 그림 */
export const STAMPS: Stamp[] = [
  { key: 'sunrise', label: '일출', d: 'M6 32 H38 M12 32 A10 10 0 0 1 32 32 M22 9 V15 M8 18 L12 22 M36 18 L32 22' },
  { key: 'sunset', label: '노을', d: 'M6 24 H38 M12 24 A10 10 0 0 0 32 24 M10 31 H34 M14 37 H30' },
  { key: 'sea', label: '바다', d: 'M4 22 Q10 14 16 22 T28 22 T40 22 M4 31 Q10 23 16 31 T28 31 T40 31' },
  { key: 'people', label: '사람', d: 'M22 6 A5 5 0 1 1 21.9 6 M22 16 V28 M14 20 H30 M22 28 L15 39 M22 28 L29 39' },
  { key: 'city', label: '도시', d: 'M6 38 H38 M9 38 V20 H17 V38 M17 38 V10 H27 V38 M27 38 V24 H35 V38 M21 15 H23 M21 21 H23' },
  { key: 'night', label: '밤하늘', d: 'M28 8 A12 12 0 1 0 36 28 A9 9 0 1 1 28 8 M9 10 L10 13 L13 14 L10 15 L9 18 L8 15 L5 14 L8 13 Z' },
];

export const MAX_STAMPS = 8;

const ACTIVE = new Set(['RECRUITING', 'RECRUITMENT_CLOSED', 'SCHEDULED', 'ONGOING']);

export function dateKey(v: string | null | undefined): string {
  return typeof v === 'string' ? v.slice(0, 10) : '';
}

export function localTodayKey(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** 오늘 → 시작일까지 남은 날(오늘 0, 지난 날은 음수) */
export function daysUntil(start: string, todayKey: string): number {
  const a = Date.UTC(+todayKey.slice(0, 4), +todayKey.slice(5, 7) - 1, +todayKey.slice(8, 10));
  const k = dateKey(start);
  const b = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

export function dDayLabel(n: number): string {
  return n <= 0 ? 'D-DAY' : `D-${n}`;
}

type G = { id: number; status: string; startDateTime: string };

/** 다음 출사: 진행 중이거나, 아직 안 끝났고 시작일이 오늘 이후인 것 중 가장 빠른 것 */
export function nextOuting<T extends G>(list: T[], todayKey: string): T | null {
  const c = (list || []).filter((g) => ACTIVE.has(g.status) && (g.status === 'ONGOING' || dateKey(g.startDateTime) >= todayKey));
  c.sort((a, b) => (a.startDateTime < b.startDateTime ? -1 : a.startDateTime > b.startDateTime ? 1 : 0));
  return c[0] ?? null;
}

export const ROLL_STEPS = ['신청', '확정', '당일', '사진', '앨범', '내 작업'] as const;

export type RollProgress = { album?: boolean; work?: boolean };

/**
 * 지금 컷(0~5), 6이면 현상 완료.
 * joined: 만든 사람·참여·대기 중 하나면 true.
 */
export function rollStep(g: G, joined: boolean, progress: RollProgress, todayKey: string): number {
  if (g.status === 'ENDED') {
    if (!joined) return 4;
    if (progress.work) return 6;
    return progress.album ? 5 : 4;
  }
  if (g.status === 'ONGOING') return 3;
  if (!joined) return 0;
  return dateKey(g.startDateTime) <= todayKey ? 2 : 1;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function write(key: string, v: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장 못 해도 화면은 동작 */ }
}

/** 종이에 찍은 도장 키 목록(찍은 순서) */
export function readPaper(id: number | string): string[] {
  const v = read<unknown>(`outing_paper_${id}`, []);
  return Array.isArray(v) ? v.filter((k) => STAMPS.some((s) => s.key === k)).slice(0, MAX_STAMPS) : [];
}
export function writePaper(id: number | string, keys: string[]) { write(`outing_paper_${id}`, keys.slice(0, MAX_STAMPS)); }

export function readRoll(id: number | string): RollProgress { return read<RollProgress>(`outing_roll_${id}`, {}) || {}; }
export function writeRoll(id: number | string, p: RollProgress) { write(`outing_roll_${id}`, p); }

/** 찍은 장면 이름(중복 제거) — "일출 · 바다" */
export function paperSummary(keys: string[]): string {
  const seen: string[] = [];
  keys.forEach((k) => { const s = STAMPS.find((x) => x.key === k); if (s && !seen.includes(s.label)) seen.push(s.label); });
  return seen.join(' · ');
}
