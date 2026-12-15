/**
 * 해피 에이전트 — "맡기기" 한 줄 해석, 진행표 단계 계산, 감시 규칙. DB 없이 테스트할 수 있는 순수 함수만.
 * PLANNING_happy-agent.md(메타 Muse 참고): 판단은 규칙, 밖으로 나가는 일은 감시 규칙을 통과해야 한다.
 * 모든 시각은 한국 시간 벽시계를 UTC 필드에 담은 값(모임 시각 저장 방식과 같다).
 */
import { HelperFacts, kstLabel, kstTime } from './gathering-helper.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/* ── 맡긴 일 상태: 표를 늘리지 않고 모임장 알림 한 줄(type AGENT_JOB, 읽음)에 담는다 ─────────── */
export const AGENT_JOB = 'AGENT_JOB';
/** 해피가 한 일 기록(모임장에게 가는 알림, related_post_id = 단계 번호) */
export const AGENT_DONE = 'AGENT_DONE';
/** 해피가 확인을 기다리는 일이 생겼다는 알림(related_post_id = 단계 번호, 단계마다 한 번) */
export const AGENT_ASK = 'AGENT_ASK';
/** 해피가 답을 몰라 모임장에게 넘긴 참여자 질문 */
export const AGENT_QUESTION = 'AGENT_QUESTION';
/** 해피가 참여자에게 보낸 알림 종류 */
export const RECRUIT_AGAIN = 'RECRUIT_AGAIN';
export const GATHERING_WRAP = 'GATHERING_WRAP';
/** 전날 안내는 기존 리마인더와 같은 종류로 보내, 받은 사람에게 기본 리마인더가 또 가지 않게 한다 */
export const DAY_REMINDER = 'GATHERING_REMINDER_DAY';

export type AgentStepKey = 'OPEN' | 'FIRST_NUDGE' | 'RECRUIT_AGAIN' | 'ANSWER' | 'CLOSE' | 'DAY_BEFORE' | 'WRAP' | 'NEXT';
/** 기록에 쓰는 단계 번호 — 바꾸지 않는다(DB에 남는다) */
export const STEP_CODE: Record<'FIRST_NUDGE' | 'RECRUIT_AGAIN' | 'DAY_BEFORE' | 'WRAP' | 'NEXT', number> = {
  FIRST_NUDGE: 1, RECRUIT_AGAIN: 2, DAY_BEFORE: 3, WRAP: 4, NEXT: 5,
};
export type ActionStep = keyof typeof STEP_CODE;
export const ACTION_STEPS = Object.keys(STEP_CODE) as ActionStep[];
export const stepOfCode = (code: number): ActionStep | null => ACTION_STEPS.find((k) => STEP_CODE[k] === code) ?? null;

export interface AgentFlags {
  /** 다시 모으기를 묻지 않고 해도 되는지 */
  recruitAgain: boolean;
  /** 전날 안내를 묻지 않고 보내도 되는지 */
  dayBefore: boolean;
  paused: boolean;
  finished: boolean;
  /** 모임장이 "안 함"을 고른 단계 */
  skipped: ActionStep[];
}

const BIT = { recruitAgain: 1, dayBefore: 2, paused: 4, finished: 8 } as const;
const skipBit = (s: ActionStep) => 1 << (8 + STEP_CODE[s]);

export function encodeFlags(f: AgentFlags): bigint {
  let n = 0;
  if (f.recruitAgain) n |= BIT.recruitAgain;
  if (f.dayBefore) n |= BIT.dayBefore;
  if (f.paused) n |= BIT.paused;
  if (f.finished) n |= BIT.finished;
  for (const s of f.skipped) n |= skipBit(s);
  return BigInt(n);
}

export function decodeFlags(v: bigint | number | null): AgentFlags {
  const n = Number(v ?? 0);
  return {
    recruitAgain: (n & BIT.recruitAgain) !== 0,
    dayBefore: (n & BIT.dayBefore) !== 0,
    paused: (n & BIT.paused) !== 0,
    finished: (n & BIT.finished) !== 0,
    skipped: ACTION_STEPS.filter((s) => (n & skipBit(s)) !== 0),
  };
}

/* ── 한 줄 해석 ─────────────────────────────────────────────── */

/** 내가 연 지난 모임에서 계산한 기억(저장하지 않는다) */
export interface AgentMemory {
  weekday: number | null;
  hour: number | null;
  minute: number | null;
  durationHours: number | null;
  maxParticipants: number | null;
  location: string | null;
  count: number;
}

export interface PastGathering { start: Date; end: Date; maxParticipants: number; location: string }

/** 가장 많이 나온 값(같으면 최근 것) — list는 최근 순 */
function mode<T>(list: T[], key: (v: T) => string): T | null {
  const counts = new Map<string, { n: number; first: number; v: T }>();
  list.forEach((v, i) => {
    const k = key(v);
    const c = counts.get(k);
    if (c) c.n++; else counts.set(k, { n: 1, first: i, v });
  });
  let best: { n: number; first: number; v: T } | null = null;
  for (const c of counts.values()) if (!best || c.n > best.n || (c.n === best.n && c.first < best.first)) best = c;
  return best?.v ?? null;
}

export function memoryFrom(past: PastGathering[]): AgentMemory {
  if (!past.length) return { weekday: null, hour: null, minute: null, durationHours: null, maxParticipants: null, location: null, count: 0 };
  const wd = mode(past, (g) => String(g.start.getUTCDay()));
  const tm = mode(past, (g) => `${g.start.getUTCHours()}:${g.start.getUTCMinutes()}`);
  const dur = mode(past, (g) => String(Math.max(1, Math.round((g.end.getTime() - g.start.getTime()) / HOUR))));
  const max = mode(past, (g) => String(g.maxParticipants));
  const loc = mode(past, (g) => g.location.trim());
  return {
    weekday: wd ? wd.start.getUTCDay() : null,
    hour: tm ? tm.start.getUTCHours() : null,
    minute: tm ? tm.start.getUTCMinutes() : null,
    durationHours: dur ? Math.min(12, Math.max(1, Math.round((dur.end.getTime() - dur.start.getTime()) / HOUR))) : null,
    maxParticipants: max ? max.maxParticipants : null,
    location: loc ? loc.location.trim().slice(0, 60) : null,
    count: past.length,
  };
}

/** "토요일 19:00에 자주 열어요" 같은 기억 문장 — 3번 이상 열었을 때만 */
export function memoryLines(m: AgentMemory): string[] {
  if (m.count < 3) return [];
  const out: string[] = [];
  if (m.weekday != null && m.hour != null) out.push(`${WEEKDAYS[m.weekday]}요일 ${pad(m.hour)}:${pad(m.minute ?? 0)}에 자주 열어요`);
  if (m.maxParticipants != null) out.push(`보통 ${m.maxParticipants}명으로 모아요`);
  if (m.location) out.push(`자주 가는 곳: ${m.location}`);
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');

export type GuessField = 'date' | 'time' | 'location' | 'count';

export interface AgentDraftFacts {
  title: string;
  location: string;
  start: Date;
  end: Date;
  recruitEnd: Date;
  maxParticipants: number;
  minParticipants: number | null;
  shootTheme: string | null;
  description: string;
  /** 한 줄에 없어서 해피가 짐작한 칸 */
  guessed: GuessField[];
  /** 짐작도 못 한 칸 — 모임장이 채워야 맡길 수 있다 */
  missing: GuessField[];
}

const THEMES = ['야경', '일몰', '노을', '일출', '해돋이', '매직아워', '골든아워', '인물', '포트레이트', '스냅', '풍경', '벚꽃', '단풍', '설경', '야간', '골목', '거리', '바다', '필름', '꽃'];
const FILLER = /^(출사|모임|모아|모아줘|모아요|모집|모집해|모집해줘|해줘|해주세요|열어|열어줘|열어주세요|만들어|만들어줘|만들어주세요|가요|갈래요|가자|같이|함께|우리|좀|사람|사람들|분|분들|명|정도|쯤|줘|주세요|하고|하는|할|찍기|찍으러|찍어요|사진|촬영|에|의|으로|로|와|과|랑|이랑|및|그리고|해서|하면|있는|가는)$/;
const WD_RE = /(일|월|화|수|목|금|토)요일/;

/** wall-clock 날짜(00:00) */
const dayOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

/** 날짜 말 → 날짜(벽시계 00:00). 못 읽으면 null. 쓴 글자는 used에 */
function parseDate(text: string, now: Date, used: string[]): Date | null {
  const today = dayOf(now);
  const rel: [RegExp, number][] = [[/오늘/, 0], [/내일/, 1], [/모레/, 2], [/글피/, 3]];
  for (const [re, n] of rel) {
    const m = text.match(re);
    if (m) { used.push(m[0]); return addDays(today, n); }
  }
  const md = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) ?? text.match(/(?<![\d:])(\d{1,2})\/(\d{1,2})(?![\d:])/);
  if (md) {
    used.push(md[0]);
    const mo = Number(md[1]) - 1;
    const da = Number(md[2]);
    if (mo < 0 || mo > 11 || da < 1 || da > 31) return null;
    let d = new Date(Date.UTC(today.getUTCFullYear(), mo, da));
    if (d.getUTCMonth() !== mo) return null;
    if (d < today) d = new Date(Date.UTC(today.getUTCFullYear() + 1, mo, da));
    return d;
  }
  const wdm = text.match(WD_RE);
  const weekend = /주말/.exec(text);
  const target = wdm ? WEEKDAYS.indexOf(wdm[1]) : weekend ? 6 : -1;
  if (target < 0) return null;
  used.push(wdm ? wdm[0] : weekend![0]);
  // 주는 월요일부터. "이번 주 토요일" = 이번 주(지났으면 다음 주), "다음 주 토요일" = 다음 주, 그냥 "토요일" = 다가오는(오늘 제외)
  const mondayIdx = (d: number) => (d + 6) % 7;
  const nextWeek = text.match(/다음\s*주|담주|다음주/);
  const thisWeek = text.match(/이번\s*주|이번주|금주/);
  if (nextWeek) {
    used.push(nextWeek[0]);
    const monday = addDays(today, 7 - mondayIdx(today.getUTCDay()));
    return addDays(monday, mondayIdx(target));
  }
  if (thisWeek) used.push(thisWeek[0]);
  let diff = (target - today.getUTCDay() + 7) % 7;
  if (diff === 0) diff = thisWeek ? 0 : 7;
  return addDays(today, diff);
}

/** 시각 말 → {h, m, sure}. sure=false면 오전/오후를 짐작 */
function parseTime(text: string, used: string[]): { h: number; m: number; sure: boolean } | null {
  const hm = text.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
  if (hm) { used.push(hm[0]); return { h: Number(hm[1]), m: Number(hm[2]), sure: true }; }
  const k = text.match(/(오전|오후|아침|낮|저녁|밤|새벽)?\s*(\d{1,2})\s*시(?:\s*(반|(\d{1,2})\s*분))?/);
  if (!k) return null;
  used.push(k[0]);
  let h = Number(k[2]);
  const m = k[3] === '반' ? 30 : k[4] ? Math.min(59, Number(k[4])) : 0;
  if (h > 24) return null;
  const mer = k[1];
  if (mer === '오후' || mer === '저녁' || mer === '밤' || mer === '낮') { if (h < 12) h += 12; if (mer === '낮' && h > 17) h -= 12; }
  if ((mer === '오전' || mer === '아침' || mer === '새벽') && h === 12) h = 0;
  if (h === 24) h = 0;
  // 오전·오후 없이 1~6시는 오후로 짐작(사진 모임에서 새벽 3시는 드물다)
  const sure = !!mer || h >= 13 || h === 0;
  if (!mer && h >= 1 && h <= 6) h += 12;
  return { h, m, sure };
}

/** 테마로 짐작하는 시작 시각 */
function themeTime(theme: string | null): { h: number; m: number } | null {
  if (!theme) return null;
  if (/야경|야간/.test(theme)) return { h: 19, m: 0 };
  if (/일몰|노을|매직아워|골든아워/.test(theme)) return { h: 17, m: 0 };
  if (/일출|해돋이/.test(theme)) return { h: 6, m: 0 };
  return null;
}

/**
 * "다음 주 토요일 한강 야경 출사, 6명 모아줘" → 모임 초안. now는 벽시계.
 * 한 줄에 없는 칸은 기억(지난 모임) → 기본값 순으로 채우고 guessed에 적는다.
 */
export function parseGoal(raw: string, now: Date, memory: AgentMemory): AgentDraftFacts {
  const text = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  const used: string[] = [];
  const guessed: GuessField[] = [];
  const missing: GuessField[] = [];

  const theme = THEMES.find((t) => text.includes(t)) ?? null;

  let date = parseDate(text, now, used);
  if (!date) {
    guessed.push('date');
    const today = dayOf(now);
    const target = memory.weekday ?? 6;
    let diff = (target - today.getUTCDay() + 7) % 7;
    if (diff < 2) diff += 7; // 적어도 이틀 뒤 — 모을 시간이 있게
    date = addDays(today, diff);
  }

  const t = parseTime(text, used);
  let h: number; let m: number;
  if (t) {
    ({ h, m } = t);
    if (!t.sure) guessed.push('time');
  } else {
    const tt = themeTime(theme) ?? (memory.hour != null ? { h: memory.hour, m: memory.minute ?? 0 } : { h: 10, m: 0 });
    ({ h, m } = tt);
    guessed.push('time');
  }
  let start = new Date(date.getTime() + h * HOUR + m * 60_000);
  // 이미 지난 시각이면 다음 주 같은 시각(짐작 표시)
  if (start.getTime() <= now.getTime() + HOUR) {
    start = addDays(start, 7);
    if (!guessed.includes('date')) guessed.push('date');
  }

  let max: number; let min: number | null = null;
  const range = text.match(/(\d{1,3})\s*[~\-]\s*(\d{1,3})\s*명/);
  const one = text.match(/(\d{1,3})\s*명/);
  if (range) {
    used.push(range[0]);
    min = Math.max(1, Math.min(Number(range[1]), Number(range[2])));
    max = Math.max(Number(range[1]), Number(range[2]));
  } else if (one) {
    used.push(one[0]);
    max = Number(one[1]);
  } else {
    max = memory.maxParticipants ?? 6;
    guessed.push('count');
  }
  max = Math.min(100, Math.max(2, max));
  if (min != null && min > max) min = max;

  // 장소 = 쓴 말(날짜·시각·인원·테마)을 지우고 남은 낱말
  let rest = text;
  for (const u of used) rest = rest.replace(u, ' ');
  for (const t of THEMES) rest = rest.split(t).join(' ');
  rest = rest.replace(/(다음|이번|담|금)\s*주/g, ' ');
  const words = rest.split(/[\s,.!?~·]+/)
    .map((w) => w.replace(/(에서|에서의|으로|에)$/, (s, _p, off: number) => (off >= 2 ? '' : s)))
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w && !FILLER.test(w) && !/^\d+$/.test(w));
  let location = words.slice(0, 4).join(' ').slice(0, 60).trim();
  if (!location) {
    if (memory.location) { location = memory.location; guessed.push('location'); } else missing.push('location');
  }

  const durationH = /야경|야간|일몰|노을|일출|해돋이/.test(theme ?? '') ? 2 : memory.durationHours ?? 3;
  const end = new Date(start.getTime() + durationH * HOUR);
  const recruitEnd = defaultRecruitEnd(start, now);
  const title = [location || '', theme ?? '', '출사'].filter(Boolean).join(' ').slice(0, 60);
  const description = `${kstLabel(start)}에 ${location || '정한 곳'}에서 ${theme ? `${theme} 사진을` : '사진을'} 같이 찍어요. 처음 오셔도 괜찮아요.`.slice(0, 300);
  return { title, location, start, end, recruitEnd, maxParticipants: max, minParticipants: min, shootTheme: theme, description, guessed, missing };
}

/** 모집 마감 기본값 — 시작 전날 21:00(지금부터 1시간 뒤 이후일 때), 아니면 시작 2시간 전, 그것도 지났으면 지금과 시작 사이 */
export function defaultRecruitEnd(start: Date, now: Date): Date {
  const prevNight = new Date(dayOf(addDays(start, -1)).getTime() + 21 * HOUR);
  if (prevNight.getTime() > now.getTime() + HOUR && prevNight < start) return prevNight;
  const twoBefore = new Date(start.getTime() - 2 * HOUR);
  if (twoBefore.getTime() > now.getTime()) return twoBefore;
  return new Date(now.getTime() + Math.max(HOUR / 2, (start.getTime() - now.getTime()) / 2));
}

/* ── 진행표: 모임 상태에서 단계 계산 ───────────────────────────────── */

export type AgentStepState = 'DONE' | 'CONFIRM' | 'DUE' | 'LATER' | 'SKIPPED' | 'PASSED' | 'ONGOING';

export interface AgentRecords {
  /** 단계 번호 → 한 시각(AGENT_DONE) */
  done: Map<number, Date>;
  /** 이 모임에 더 모으기를 보낸 첫 시각(헬퍼 카드로 보낸 것 포함) */
  nudgeAt: Date | null;
  /** 기본 전날 리마인더가 이미 나갔는지 */
  dayReminderSent: boolean;
  /** 넘긴 질문 수 */
  questions: number;
}

export interface AgentStepView {
  key: AgentStepKey;
  state: AgentStepState;
  /** 묻지 않고 해도 되는 단계인지 */
  auto: boolean;
  label: string;
  /** 언제·왜 */
  when: string;
  at: Date | null;
}

const ACTIVE = ['RECRUITING', 'RECRUITMENT_CLOSED', 'SCHEDULED'];

/**
 * 맡긴 모임의 단계들. CONFIRM = 모임장 확인 필요, DUE = 묻지 않고 해도 되는 일(배치가 한다),
 * LATER = 아직 때가 아님, PASSED = 때가 지나 안 해도 됨.
 */
export function agentSteps(f: HelperFacts, createdAt: Date, flags: AgentFlags, rec: AgentRecords, now: Date): AgentStepView[] {
  const t = now.getTime();
  const seats = f.participantCount < f.maxParticipants;
  const recruiting = f.status === 'RECRUITING';
  const ended = f.status === 'ENDED' || (f.status === 'ONGOING' && f.end.getTime() <= t) || f.end.getTime() <= t;
  const skipped = (s: ActionStep) => flags.skipped.includes(s);
  const ends = f.category === 'PERFORMANCE' ? '모임이 끝나면' : '출사가 끝나면';
  const out: AgentStepView[] = [];

  out.push({ key: 'OPEN', state: 'DONE', auto: false, label: '모임 열기', when: '맡긴 날', at: createdAt });

  // 첫 모으기 — 언제나 묻는다(처음 밖으로 보내는 일)
  {
    const at = rec.done.get(STEP_CODE.FIRST_NUDGE) ?? rec.nudgeAt;
    let state: AgentStepState;
    if (at) state = 'DONE';
    else if (skipped('FIRST_NUDGE')) state = 'SKIPPED';
    else if (recruiting && seats) state = 'CONFIRM';
    else state = 'PASSED';
    out.push({ key: 'FIRST_NUDGE', state, auto: false, label: '팔로워·지난 참여자에게 알리기', when: '모임을 연 뒤', at: at ?? null });
  }

  // 다시 모으기 — 마감 48시간 전, 자리가 남았을 때
  {
    const at = rec.done.get(STEP_CODE.RECRUIT_AGAIN) ?? null;
    const dueFrom = f.recruitEnd.getTime() - 48 * HOUR;
    let state: AgentStepState;
    if (at) state = 'DONE';
    else if (skipped('RECRUIT_AGAIN')) state = 'SKIPPED';
    else if (!recruiting || f.recruitEnd.getTime() <= t) state = 'PASSED';
    else if (!seats) state = 'PASSED';
    else if (t >= dueFrom) state = flags.recruitAgain ? 'DUE' : 'CONFIRM';
    else state = 'LATER';
    out.push({
      key: 'RECRUIT_AGAIN', state, auto: flags.recruitAgain, label: '자리가 남으면 아직 답 없는 분께 한 번 더',
      when: state === 'LATER' ? `${kstLabel(new Date(dueFrom))}쯤` : '모집 마감 48시간 전', at,
    });
  }

  // 질문 답하기 — 끝나기 전까지 계속
  if (!ended) {
    out.push({
      key: 'ANSWER', state: 'ONGOING', auto: true, label: '참여자 질문에 답하기',
      when: rec.questions ? `모르는 질문 ${rec.questions}개를 넘겼어요` : '모르는 건 모임장에게 넘겨요', at: null,
    });
  }

  // 모집 닫기 — 기존 배치가 마감 시각에 닫는다
  out.push({
    key: 'CLOSE', state: recruiting ? 'LATER' : 'DONE', auto: true, label: '모집 마감',
    when: recruiting ? `${kstLabel(f.recruitEnd)}에 자동으로` : '마감했어요', at: recruiting ? null : f.recruitEnd,
  });

  // 전날 안내 — 시작 26시간~2시간 전. 기본 리마인더가 먼저 나갔으면 안 해도 된다
  {
    const at = rec.done.get(STEP_CODE.DAY_BEFORE) ?? null;
    const from = f.start.getTime() - 26 * HOUR;
    const until = f.start.getTime() - 2 * HOUR;
    let state: AgentStepState;
    if (at) state = 'DONE';
    else if (skipped('DAY_BEFORE')) state = 'SKIPPED';
    else if (rec.dayReminderSent || t >= until || !(ACTIVE.includes(f.status) || recruiting)) state = 'PASSED';
    else if (t >= from) state = f.participantCount > 0 ? (flags.dayBefore ? 'DUE' : 'CONFIRM') : 'PASSED';
    else state = 'LATER';
    out.push({
      key: 'DAY_BEFORE', state, auto: flags.dayBefore, label: '참여자에게 전날 안내 보내기',
      when: state === 'PASSED' && rec.dayReminderSent && !at ? '기본 안내로 대신 갔어요' : state === 'LATER' ? `${kstLabel(new Date(from))}쯤` : '시작 하루 전', at,
    });
  }

  // 마무리 — 끝난 뒤 참여자에게 고마움 + 앨범 안내(모임장이 누름)
  {
    const at = rec.done.get(STEP_CODE.WRAP) ?? null;
    let state: AgentStepState;
    if (at) state = 'DONE';
    else if (skipped('WRAP')) state = 'SKIPPED';
    else if (!ended) state = 'LATER';
    else if (t > f.end.getTime() + 7 * DAY || f.participantCount === 0) state = 'PASSED';
    else state = 'CONFIRM';
    out.push({ key: 'WRAP', state, auto: false, label: '끝난 뒤 고마움·앨범 안내', when: ends, at });
  }

  // 다음 제안 — 끝나면 바로 진행표에 보이고(같은 모임 다시 열기), 확인 요청 알림은 반나절 뒤에만(NEXT_ASK_AFTER)
  {
    const at = rec.done.get(STEP_CODE.NEXT) ?? null;
    let state: AgentStepState;
    if (at) state = 'DONE';
    else if (skipped('NEXT')) state = 'SKIPPED';
    else if (!ended) state = 'LATER';
    else if (t > f.end.getTime() + 14 * DAY) state = 'PASSED';
    else state = 'CONFIRM';
    out.push({ key: 'NEXT', state, auto: false, label: '같은 모임 다시 열기 제안', when: ends, at });
  }
  return out;
}

/** 다음 제안 확인 요청 알림은 끝나고 이만큼 지난 뒤에만 보낸다(끝나자마자 알림이 몰리지 않게) */
export const NEXT_ASK_AFTER = 12 * HOUR;

/** 맡긴 일이 끝났는지 — 마지막 단계(다음 제안)를 했거나 건너뛰었거나 때가 지났으면 */
export function agentFinished(steps: AgentStepView[]): boolean {
  const next = steps.find((s) => s.key === 'NEXT');
  return !!next && (next.state === 'DONE' || next.state === 'SKIPPED' || next.state === 'PASSED');
}

/* ── 감시 규칙(Muse의 Sentinel 대응): 밖으로 나가는 모든 행동이 통과해야 한다 ───────────── */

export const AGENT_MAX_RECIPIENTS = 200;

export interface GuardInput {
  /** 해피가 스스로(배치) 하는 일인지 — 모임장이 누른 일은 밤에도 보낸다 */
  automatic: boolean;
  now: Date;
  ownerStatus: string | null;
  recipientCount: number;
  paused: boolean;
}

/** 보내면 안 되는 이유(보내도 되면 null). HOLD로 시작하면 나중에 다시 해 본다 */
export function agentGuard(g: GuardInput): string | null {
  if (g.ownerStatus !== 'ACTIVE') return '모임장 계정을 쓸 수 없어 해피가 멈췄어요.';
  if (g.paused) return '해피가 멈춰 있어요.';
  if (g.recipientCount <= 0) return '보낼 사람이 없어요.';
  if (g.recipientCount > AGENT_MAX_RECIPIENTS) return `한 번에 ${AGENT_MAX_RECIPIENTS}명까지만 보낼 수 있어요.`;
  const h = g.now.getUTCHours();
  if (g.automatic && (h >= 22 || h < 8)) return 'HOLD: 밤 10시~아침 8시에는 보내지 않아요.';
  return null;
}

/* ── 보내는 글(규칙 문구, 300자) — 끝에 해피가 대신 보냈다고 밝힌다 ───────────── */

export const BY_HAPPY = ' (해피가 대신 보냄)';
const clip = (s: string) => (s.length + BY_HAPPY.length > 300 ? `${s.slice(0, 300 - BY_HAPPY.length - 1)}…` : s) + BY_HAPPY;

export function recruitAgainMessage(f: HelperFacts, creatorName: string | null): string {
  const left = Math.max(0, f.maxParticipants - f.participantCount);
  const who = creatorName?.trim() ? `${creatorName.trim()}님의 ` : '';
  return clip(`${who}'${f.title}' 자리가 ${left}개 남았어요 · 모집 마감 ${kstLabel(f.recruitEnd)} · ${kstLabel(f.start)} · ${f.location}`);
}

export function dayBeforeMessage(f: HelperFacts): string {
  const intro = (f.locationIntro ?? '').split('\n').map((x) => x.trim()).find(Boolean);
  const prep = (f.preparationNote ?? '').split('\n').map((x) => x.trim()).find(Boolean);
  const parts = [`'${f.title}' ${kstLabel(f.start)} – ${kstTime(f.end)}`, `${f.location}${intro ? `(${intro.slice(0, 60)})` : ''}`];
  if (prep) parts.push(`준비물: ${prep.slice(0, 60)}`);
  parts.push('늦으면 앱에서 "조금 늦어요"를 눌러 주세요');
  return clip(parts.join(' · '));
}

export function wrapMessage(f: HelperFacts): string {
  return clip(`'${f.title}' 함께해 주셔서 고마워요. 찍은 사진은 모임 앨범에 올리고 베스트 3장도 골라 주세요`);
}

/** 넘긴 질문 알림 — 질문은 120자까지만, 묻는 사람 이름은 넣지 않는다 */
export function questionMessage(title: string, question: string): string {
  const q = question.replace(/\s+/g, ' ').trim().slice(0, 120);
  return `'${title}' 참여자 질문을 해피가 몰라 넘겨요: "${q}" — 모임 정보에 적어 두면 해피가 다음부터 답해요.`.slice(0, 300);
}
