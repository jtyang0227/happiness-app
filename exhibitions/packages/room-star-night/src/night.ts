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

export interface View { width: number; height: number; /** 가운데가 바라보는 방위(°) */ look: number }
export const horizonOf = (v: View): number => v.height * 0.8;
/** 하늘 1라디안이 지평선 가운데서 차지하는 픽셀. 높이 75도쯤이 화면 위 끝에 닿는다 */
export const scaleOf = (v: View): number => horizonOf(v) / 1.53;

/** 평사도법 — 가운데를 지평선에 두어 지평선이 곧은 줄이 되고 별자리 모양은 그대로다. 등 뒤는 null */
export function project({ altitude, azimuth }: Horizontal, v: View): { x: number; y: number } | null {
  const alt = altitude * RAD;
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

/** 단추로 셀 때 고를 별: 낱말이 겹치지 않을 만큼 떨어진 것 가운데 가장 밝은 별 */
export function nextStar(seen: readonly Seen[], v: View, counted: ReadonlySet<number>, gap = 84): number | null {
  const taken = seen.filter((s) => counted.has(s.index));
  // STARS가 밝은 차례라 앞에서부터 찾으면 가장 밝은 별이다
  const free = seen.find((s) => !counted.has(s.index) && s.altitude > 8
    && s.x > 24 && s.x < v.width - 96 && s.y > 72
    && taken.every((t) => Math.abs(t.y - s.y) > 28 || Math.abs(t.x - s.x) > gap));
  return free?.index ?? null;
}
