/** 하늘 좌표 계산의 바탕 — 시각(UTC ms)과 보는 곳(위도·경도)으로 높이·방위를 구한다. */
export const RAD = Math.PI / 180;

export interface Horizontal {
  /** 높이(°). 지평선이 0, 머리 위가 90 */
  altitude: number;
  /** 방위(°). 북이 0, 시계 방향(동 90 · 남 180 · 서 270) */
  azimuth: number;
}

/** J2000.0 부터 지난 날수 */
export function daysSinceJ2000(utcMs: number): number {
  return utcMs / 86400000 + 2440587.5 - 2451545.0;
}

/** 그리니치 평균 항성시(시간, 0~24) */
export function gmstHours(utcMs: number): number {
  const h = (18.697374558 + 24.06570982441908 * daysSinceJ2000(utcMs)) % 24;
  return h < 0 ? h + 24 : h;
}

/** 적도 좌표(적경·적위, °) → 그 시각 그 자리의 높이·방위 */
export function equatorialToHorizontal(raDeg: number, decDeg: number, utcMs: number, lat: number, lng: number): Horizontal {
  const h = (gmstHours(utcMs) * 15 + lng - raDeg) * RAD;
  const dec = decDeg * RAD;
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.sin(h) * Math.cos(dec), Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(h));
  return { altitude: alt / RAD, azimuth: (az / RAD + 360) % 360 };
}

const KST_MS = 9 * 3600000;

/** 'YYYY-MM-DD' + 자정부터 분 → UTC ms (한국 시간 벽시계 기준) */
export function kstToUtc(dateKey: string, minutes: number): number {
  const [y = 1970, m = 1, d = 1] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d) + minutes * 60000 - KST_MS;
}

/** UTC ms → 한국 시간 날짜 키와 자정부터 분 */
export function utcToKst(utcMs: number): { dateKey: string; minutes: number; seconds: number } {
  const t = new Date(utcMs + KST_MS);
  const dateKey = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
  return { dateKey, minutes: t.getUTCHours() * 60 + t.getUTCMinutes(), seconds: t.getUTCSeconds() };
}

export const hhmm = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m) % 60).padStart(2, '0')}`;

const DIRS = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동', '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'] as const;
export const compass = (az: number): string => DIRS[Math.round(az / 22.5) % 16] ?? '북';
