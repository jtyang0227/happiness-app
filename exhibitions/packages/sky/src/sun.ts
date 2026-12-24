/**
 * 해의 자리 — 해피니스 웹의 "빛 예보"(apps/web/src/utils/sunlight.ts) 계산식을 공통 패키지로 옮긴 것.
 * 서버·외부 API 없이 천문 근사식(NOAA 간이식)으로 계산한다. 해 뜸·짐은 몇 분쯤 다를 수 있다.
 */
import { RAD, daysSinceJ2000, equatorialToHorizontal, kstToUtc, type Horizontal } from './horizon';

/** 해의 적도 좌표(°) */
export function sunEquatorial(utcMs: number): { raDeg: number; decDeg: number } {
  const n = daysSinceJ2000(utcMs);
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  return { raDeg: ((ra / RAD) + 360) % 360, decDeg: dec / RAD };
}

/** 해 높이·방위 */
export function sunPosition(utcMs: number, lat: number, lng: number): Horizontal {
  const { raDeg, decDeg } = sunEquatorial(utcMs);
  return equatorialToHorizontal(raDeg, decDeg, utcMs, lat, lng);
}

export interface SunDay {
  /** 자정부터 분(한국 시간). 그날 일어나지 않으면 null */
  dawn: number | null;
  sunrise: number | null;
  morningGoldenEnd: number | null;
  noon: number;
  eveningGoldenStart: number | null;
  sunset: number | null;
  dusk: number | null;
}

/** 그날의 해 뜸·골든아워·박명. 1분 간격으로 훑어 높이가 기준을 지나는 때를 찾는다 */
export function sunDay(dateKey: string, lat: number, lng: number): SunDay {
  const alts: number[] = [];
  for (let m = 0; m <= 1440; m++) alts.push(sunPosition(kstToUtc(dateKey, m), lat, lng).altitude);
  const at = (m: number) => alts[m] ?? 0;
  const up = (th: number) => { for (let m = 1; m <= 1440; m++) if (at(m - 1) < th && at(m) >= th) return m; return null; };
  const down = (th: number) => { for (let m = 1440; m >= 1; m--) if (at(m - 1) >= th && at(m) < th) return m; return null; };
  let noon = 0;
  for (let m = 1; m <= 1440; m++) if (at(m) > at(noon)) noon = m;
  return {
    dawn: up(-6), sunrise: up(-0.833), morningGoldenEnd: up(6), noon,
    eveningGoldenStart: down(6), sunset: down(-0.833), dusk: down(-6),
  };
}

/** 낮의 길이(시간). 해가 지지 않으면 24, 뜨지 않으면 0 */
export function dayLengthHours(utcMs: number, lat: number): number {
  const dec = sunEquatorial(utcMs).decDeg * RAD;
  const phi = lat * RAD;
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (cosH <= -1) return 24;
  if (cosH >= 1) return 0;
  return (2 * Math.acos(cosH)) / RAD / 15;
}

export type LightPhase = 'night' | 'blue' | 'golden' | 'day';

/** 해 높이로 나눈 빛의 구간: 밤(-6° 아래) · 푸른 시간(-6~0°) · 골든아워(0~6°) · 낮 */
export function lightPhase(altitude: number): LightPhase {
  if (altitude < -6) return 'night';
  if (altitude < -0.833) return 'blue';
  if (altitude < 6) return 'golden';
  return 'day';
}

/** 키가 1일 때 그림자 길이. 해가 지평선 아래면 null */
export function shadowRatio(altitude: number): number | null {
  if (altitude <= 0.5) return null;
  return 1 / Math.tan(altitude * RAD);
}
