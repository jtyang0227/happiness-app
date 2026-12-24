/** 1941년 11월 5일 밤의 달과 밝은 행성. 자료는 scripts/build-bodies.mjs 로 뽑는다. */
import data from './bodies-1941-11-05.json';

export interface Planet { name: string; raDeg: number; decDeg: number; magnitude: number }

export const PLANETS: readonly Planet[] = data.planets;

/** 달이 빛나는 면의 비율(0~1) */
export const MOON_LIT: number = data.moonLit;

/** 1941-11-05 0시(한국 시간)부터 지난 분 → 달의 적도 좌표. 1시간 간격 값을 잇는다 */
export function moonEquatorial(minutes: number): { raDeg: number; decDeg: number } {
  const rows = data.moon as number[][];
  const first = rows[0]?.[0] ?? 0;
  const i = Math.max(0, Math.min(rows.length - 2, Math.floor((minutes - first) / 60)));
  const [m0 = 0, ra0 = 0, dec0 = 0] = rows[i] ?? [];
  const [, ra1 = 0, dec1 = 0] = rows[i + 1] ?? [];
  const t = (minutes - m0) / 60;
  return { raDeg: ra0 + (ra1 - ra0) * t, decDeg: dec0 + (dec1 - dec0) * t };
}
