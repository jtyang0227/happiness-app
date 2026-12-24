/** 별 — 1941년 11월 5일 밤 기준 적도 좌표와 밝기(5.0등급까지). 자료는 scripts/build-stars.mjs 로 뽑는다. */
import catalog from './stars-1941-11-05.json';
import { equatorialToHorizontal, type Horizontal } from './horizon';

export interface Star {
  raDeg: number;
  decDeg: number;
  /** 겉보기 등급. 작을수록 밝다 */
  magnitude: number;
  /** Hipparcos 번호(없으면 0) */
  hip: number;
}

export const STAR_EPOCH: string = catalog.epoch;
export const STAR_SOURCE: string = catalog.source;

export const STARS: readonly Star[] = (catalog.stars as number[][]).map(([raDeg = 0, decDeg = 0, magnitude = 9, hip = 0]) => ({ raDeg, decDeg, magnitude, hip }));

export function starPosition(star: Star, utcMs: number, lat: number, lng: number): Horizontal {
  return equatorialToHorizontal(star.raDeg, star.decDeg, utcMs, lat, lng);
}

/** 등급 → 화면 밝기(0~1). 5등급이 가장 어둡고 0등급보다 밝으면 1 */
export function starBrightness(magnitude: number): number {
  const b = Math.pow(10, -0.4 * magnitude * 0.55);
  return Math.max(0.06, Math.min(1, b));
}
