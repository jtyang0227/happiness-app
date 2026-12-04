/**
 * 빛 예보(시안 G) — 출사 날짜·지역으로 해의 높이·방향과 해 뜸·골든아워를 계산한다.
 * 서버·외부 API 없이 천문 근사식(NOAA 간이식, 오차 1~2분)으로 계산하고, 좌표는 시·도 대표 지점이라
 * 실제 장소와 몇 분 차이 날 수 있다. 모임 시각은 한국 시간 벽시계 문자열이다.
 */
import { regionOf } from './outingRegion';

/** 시·도 대표 좌표(위도, 경도) — outingRegion의 키와 같다 */
export const REGION_LATLNG: Record<string, [number, number]> = {
  서울: [37.57, 126.98], 인천: [37.46, 126.71], 경기: [37.27, 127.01], 강원: [37.8, 128.6],
  충북: [36.64, 127.49], 충남: [36.66, 126.67], 세종: [36.48, 127.29], 대전: [36.35, 127.38],
  전북: [35.82, 127.15], 광주: [35.16, 126.85], 전남: [34.82, 126.46], 경북: [36.25, 128.75],
  대구: [35.87, 128.6], 울산: [35.54, 129.31], 경남: [35.24, 128.69], 부산: [35.18, 129.08],
  제주: [33.5, 126.53],
};

const RAD = Math.PI / 180;
const KST_MS = 9 * 3600000;

export function latLngOf(location: string | null | undefined): { region: string; lat: number; lng: number } | null {
  const r = regionOf(location);
  if (!r) return null;
  const [lat, lng] = REGION_LATLNG[r.key];
  return { region: r.key, lat, lng };
}

/** 해 높이(°, 지평선 0)·방위(°, 북 0 시계 방향) */
export function sunPosition(utcMs: number, lat: number, lng: number) {
  const n = utcMs / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const h = (gmst * 15 + lng) * RAD - ra;
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.sin(h) * Math.cos(dec), Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(h));
  return { altitude: alt / RAD, azimuth: ((az / RAD) + 360) % 360 };
}

/** 'YYYY-MM-DD' + 자정부터 분 → UTC ms (한국 시간 벽시계 기준) */
export function kstToUtc(dateKey: string, minutes: number) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d) + minutes * 60000 - KST_MS;
}

export function sunAt(dateKey: string, minutes: number, lat: number, lng: number) {
  return sunPosition(kstToUtc(dateKey, minutes), lat, lng);
}

export interface SunDay {
  sunrise: number | null; sunset: number | null;
  /** 아침 골든아워 끝, 저녁 골든아워 시작(해 높이 6°) */
  morningGoldenEnd: number | null; eveningGoldenStart: number | null;
  /** 박명(해 높이 -6°) — 푸른 시간의 바깥쪽 끝 */
  dawn: number | null; dusk: number | null;
  noon: number;
}

/** 그날의 해 뜸·골든아워 등(자정부터 분). 1분 간격으로 훑어 높이가 기준을 지나는 때를 찾는다 */
export function sunDay(dateKey: string, lat: number, lng: number): SunDay {
  const alts: number[] = [];
  for (let m = 0; m <= 1440; m++) alts.push(sunAt(dateKey, m, lat, lng).altitude);
  const up = (th: number) => { for (let m = 1; m <= 1440; m++) if (alts[m - 1] < th && alts[m] >= th) return m; return null; };
  const down = (th: number) => { for (let m = 1440; m >= 1; m--) if (alts[m - 1] >= th && alts[m] < th) return m; return null; };
  let noon = 0;
  for (let m = 1; m <= 1440; m++) if (alts[m] > alts[noon]) noon = m;
  return {
    sunrise: up(-0.833), sunset: down(-0.833), morningGoldenEnd: up(6), eveningGoldenStart: down(6),
    dawn: up(-6), dusk: down(-6), noon,
  };
}

export const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const DIRS = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동', '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'];
export const compass = (az: number) => DIRS[Math.round(az / 22.5) % 16];

/** 키 1인 사람의 그림자 길이 배수 — 해가 지평선 아래면 null */
export function shadowRatio(alt: number): number | null {
  if (alt <= 0.5) return null;
  return 1 / Math.tan(alt * RAD);
}

export interface LightPhase { key: string; title: string; tip: string; dark: boolean; warm: boolean }

/** 해 높이와 오전/오후로 빛 단계와 촬영 팁을 고른다 */
export function lightPhase(alt: number, morning: boolean): LightPhase {
  if (alt < -6) return { key: 'night', title: '밤', tip: '삼각대를 세우고 긴 노출로 불빛 궤적이나 야경을 찍어 보세요.', dark: true, warm: false };
  if (alt < -1.5) return { key: 'blue', title: morning ? '푸른 시간 · 해 뜨기 전' : '푸른 시간 · 해 진 뒤', tip: '하늘이 남색으로 가라앉아요. 1~2초 노출로 물결을 부드럽게, 불 켜진 건물과 함께 담아 보세요.', dark: true, warm: false };
  if (alt < 1.5) return { key: 'horizon', title: morning ? '해 뜸' : '해 짐', tip: '해가 지평선에 걸린 몇 분이에요. 연사로 찍고, 사람은 실루엣으로 세워 보세요.', dark: false, warm: true };
  if (alt < 6) return { key: 'golden', title: '골든아워', tip: '빛이 낮고 따뜻해요. 해를 등지면 그림자가 길게, 마주 보면 역광 실루엣이 살아나요.', dark: false, warm: true };
  if (alt < 20) return { key: 'soft', title: '부드러운 빛', tip: '인물 찍기 좋은 시간이에요. 얼굴 한쪽에만 빛이 드는 각도로 세워 보세요.', dark: false, warm: false };
  if (alt < 45) return { key: 'day', title: '맑은 낮빛', tip: '색이 또렷해요. 하늘·간판·건물처럼 색이 선명한 장면에 좋아요.', dark: false, warm: false };
  return { key: 'harsh', title: '강한 빛', tip: '그림자가 짧고 대비가 세요. 그늘을 찾거나 흑백으로 질감을 찍어 보세요.', dark: false, warm: false };
}

export interface LightChip { minutes: number; label: string; event?: string }

/**
 * 고를 시각 목록 — 모임 시작~끝을 30분(4시간 넘으면 1시간) 간격으로, 그 사이(시작 1시간 전부터)의
 * 해 뜸·해 짐·골든아워 경계를 끼워 넣는다. 10분 안에 겹치면 사건 쪽을 남긴다. 최대 12개.
 */
export function lightChips(startMin: number, endMin: number, day: SunDay): LightChip[] {
  const end = Math.max(startMin, Math.min(endMin, 1439));
  const step = end - startMin > 240 ? 60 : 30;
  const out: LightChip[] = [];
  for (let m = startMin; m <= end; m += step) out.push({ minutes: m, label: hhmm(m) });
  const events: [number | null, string][] = [
    [day.sunrise, '해 뜸'], [day.morningGoldenEnd, '골든아워 끝'], [day.eveningGoldenStart, '골든아워'], [day.sunset, '해 짐'],
  ];
  for (const [m, name] of events) {
    if (m == null || m < startMin - 60 || m > end) continue;
    for (let i = out.length - 1; i >= 0; i--) if (!out[i].event && Math.abs(out[i].minutes - m) < 10) out.splice(i, 1);
    out.push({ minutes: m, label: hhmm(m), event: name });
  }
  out.sort((a, b) => a.minutes - b.minutes);
  return out.slice(0, 12);
}

/** 'YYYY-MM-DDTHH:mm:ss' → { dateKey, minutes } */
export function splitWallClock(s: string | null | undefined): { dateKey: string; minutes: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(s ?? '');
  return m ? { dateKey: m[1], minutes: Number(m[2]) * 60 + Number(m[3]) } : null;
}
