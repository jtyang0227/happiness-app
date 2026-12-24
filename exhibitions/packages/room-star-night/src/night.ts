/** 하룻밤의 흐름과 하늘을 화면에 펴는 셈 — 그리기와 화면 부품은 모른다. */
import { RAD, SEOUL, STARS, equatorialToHorizontal, kstToUtc, moonEquatorial, starPosition, sunPosition, type Horizontal } from '@exhibit/sky';
import { loopPhase, ramp } from '@exhibit/ui';

export const NIGHT = '1941-11-05';
/** 하룻밤이 지나가는 데 걸리는 시간 */
export const NIGHT_MS = 180_000;
/** 움직임 줄이기에서 멈춰 있는 때: 밤 11시 */
export const STILL_MINUTES = 23 * 60;

const FROM = 21 * 60;
const TO = 30 * 60 + 50; // 이튿날 아침 6시 50분
const HOLD = 0.9; // 여기서부터는 아침에 머문다

/** 낱말은 별을 센 차례대로 돌아간다. 윤동주 「별 헤는 밤」(1941)에서 */
export const WORDS = ['추억', '사랑', '쓸쓸함', '동경', '시', '어머니'] as const;
export const wordOf = (count: number): string => WORDS[(count - 1) % WORDS.length] ?? WORDS[0];
export const CLOSING = ['이제 다 못 헤는 것은', '쉬이 아침이 오는 까닭이요'] as const;

export interface Moment {
  /** 몇 번째 밤인지. 바뀌면 센 별을 지운다 */
  night: number;
  /** 11월 5일 0시부터 지난 분 */
  minutes: number;
  utcMs: number;
  sun: Horizontal;
  moon: Horizontal;
  /** 별이 보이는 정도. 동이 트면 0 */
  stars: number;
  /** 마지막 구절이 보이는 정도 */
  closing: number;
  /** 밤과 밤 사이의 어둠. 0이면 캄캄하다 */
  veil: number;
}

export function momentAt(nowMs: number, still = false): Moment {
  const p = loopPhase(nowMs, NIGHT_MS);
  const minutes = still ? STILL_MINUTES : FROM + Math.min(1, p / HOLD) * (TO - FROM);
  const utcMs = kstToUtc(NIGHT, minutes);
  const sun = sunPosition(utcMs, SEOUL.lat, SEOUL.lng);
  const m = moonEquatorial(minutes);
  return {
    night: still ? 0 : Math.floor(nowMs / NIGHT_MS),
    minutes,
    utcMs,
    sun,
    moon: equatorialToHorizontal(m.raDeg, m.decDeg, utcMs, SEOUL.lat, SEOUL.lng),
    stars: 1 - ramp(sun.altitude, -15, -4),
    closing: still ? 0 : ramp(p, 0.88, 0.91) * (1 - ramp(p, 0.97, 0.985)),
    veil: still ? 1 : ramp(p, 0, 0.015) * (1 - ramp(p, 0.985, 0.999)),
  };
}

export function clockText(minutes: number): string {
  const m = Math.floor(minutes) % 1440;
  const h = Math.floor(m / 60);
  const part = h >= 18 ? '밤' : h < 6 ? '새벽' : '아침';
  return `${part} ${h % 12 === 0 ? 12 : h % 12}시 ${String(m % 60).padStart(2, '0')}분`;
}

export interface View {
  width: number;
  height: number;
  /** 가운데가 바라보는 방위(°) */
  look: number;
  /** 화면 여러 대를 이어 하늘을 두른다. width는 벽 전체 너비 */
  around?: boolean;
}
export const horizonOf = (v: View): number => v.height * 0.8;
/**
 * 하늘 1라디안이 지평선 가운데서 차지하는 픽셀. 높이 75도쯤이 화면 위 끝에 닿는다.
 * 벽이 아주 길면 하늘 한 바퀴가 벽을 꼭 채울 만큼 키운다. 같은 별이 두 번 나오지 않는다.
 */
export const scaleOf = (v: View): number => {
  const byHeight = horizonOf(v) / 1.53;
  return v.around ? Math.max(byHeight, v.width / (2 * Math.PI)) : byHeight;
};

/**
 * 하늘을 화면에 편다. 두 방법 모두 지평선이 곧은 줄이고 별자리 모양이 일그러지지 않는다.
 * 화면 한 대는 평사도법(등 뒤는 null), 여러 대는 옆으로 끝없이 이어지는 메르카토르 도법.
 */
export function project({ altitude, azimuth }: Horizontal, v: View): { x: number; y: number } | null {
  const alt = altitude * RAD;
  if (v.around) {
    if (altitude > 85) return null; // 천정은 끝없이 멀어진다
    const turn = ((((azimuth - v.look + 180) % 360) + 360) % 360 - 180) * RAD;
    return { x: v.width / 2 + scaleOf(v) * turn, y: horizonOf(v) - scaleOf(v) * Math.asinh(Math.tan(alt)) };
  }
  const turn = (azimuth - v.look) * RAD;
  const facing = Math.cos(alt) * Math.cos(turn);
  if (facing < -0.6) return null;
  const k = (2 / (1 + facing)) * scaleOf(v);
  return { x: v.width / 2 + k * Math.cos(alt) * Math.sin(turn), y: horizonOf(v) - k * Math.sin(alt) };
}

export interface Seen { index: number; x: number; y: number; altitude: number }

/** 지금 화면 안에 떠 있는 별 */
export function starsInView(utcMs: number, v: View): Seen[] {
  const seen: Seen[] = [];
  STARS.forEach((star, index) => {
    const h = starPosition(star, utcMs, SEOUL.lat, SEOUL.lng);
    if (h.altitude <= 0) return;
    const at = project(h, v);
    if (at && at.x >= 0 && at.x <= v.width && at.y >= 0) seen.push({ index, ...at, altitude: h.altitude });
  });
  return seen;
}

/** 누른 자리의 별. 가까운 별을 고르되 밝은 별 쪽으로 조금 기운다 */
export function pickStar(seen: readonly Seen[], x: number, y: number, counted: ReadonlySet<number>, radius = 36): number | null {
  let best: number | null = null;
  let score = Infinity;
  for (const s of seen) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d > radius || counted.has(s.index)) continue;
    const value = d + (STARS[s.index]?.magnitude ?? 5) * 4;
    if (value < score) { score = value; best = s.index; }
  }
  return best;
}

/**
 * 저절로 셀 때 고를 별: 낱말이 겹치지도, 화면(screen 너비) 사이에 걸리지도 않을 자리에서 가장 밝은 별.
 * chain을 주면 마지막에 센 별에서 reach 안을 먼저 살피고, 그 별이 east보다 오른쪽이면 동쪽(왼쪽)부터 본다.
 * 하늘은 서쪽으로 돌기 때문에, 이렇게 해야 센 별이 지는 쪽에 몰리지 않고 벽 전체로 퍼진다.
 */
export function nextStar(seen: readonly Seen[], counted: ReadonlySet<number>, screen: number, chain?: { reach: number; east: number }): number | null {
  const taken = seen.filter((s) => counted.has(s.index));
  // STARS가 밝은 차례라 앞쪽일수록 밝은 별이다
  const free = seen.filter((s) => !counted.has(s.index) && s.altitude > 8
    && s.x % screen > 24 && s.x % screen < screen - 96 && s.y > 72
    && taken.every((t) => Math.abs(t.y - s.y) > 28 || Math.abs(t.x - s.x) > 84));
  const last = [...counted].at(-1);
  const from = chain && taken.find((s) => s.index === last);
  const near = from ? free.filter((s) => Math.hypot(s.x - from.x, s.y - from.y) < chain!.reach) : [];
  return ((from && from.x > chain!.east ? near.find((s) => s.x < from.x - 40) : undefined) ?? near[0] ?? free[0])?.index ?? null;
}

/** 저절로 셀 때 별 하나에 두는 시간 */
export const COUNT_MS = 5000;
/** 별이 이만큼은 보여야 센다 */
export const COUNTABLE = 0.3;

/** 벽에서는 이 거리 안의 별을 이어 센다. 선이 벽을 가로지르지 않고 별자리처럼 이어진다 */
const REACH = 280;

export interface Tally { night: number; step: number; stars: readonly number[] }

/**
 * 여러 화면이 함께 센 별. 시각과 벽의 모양만으로 정해지므로,
 * 서로 연락하지 않는 화면들도, 밤중에 뒤늦게 켠 화면도 같은 별을 센다.
 */
export function tallyAt(nowMs: number, v: View, screen: number, from?: Tally): Tally {
  const night = Math.floor(nowMs / NIGHT_MS);
  const step = Math.floor((nowMs - night * NIGHT_MS) / COUNT_MS);
  let tally = from && from.night === night && from.step <= step ? from : { night, step: 0, stars: [] };
  while (tally.step < step) {
    const next = tally.step + 1;
    const moment = momentAt(night * NIGHT_MS + next * COUNT_MS);
    const star = moment.stars > COUNTABLE ? nextStar(starsInView(moment.utcMs, v), new Set(tally.stars), screen, { reach: REACH, east: v.width * 0.25 }) : null;
    tally = { night, step: next, stars: star === null ? tally.stars : [...tally.stars, star] };
  }
  return tally;
}
