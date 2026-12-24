/** 아홉 화면이 함께 읽는 값 — 그림은 없고 계산만 있다. */
import { dayLengthHours, kstToUtc, lightPhase, shadowRatio, sunDay, sunPosition, utcToKst, type LightPhase, type Place } from '@exhibit/sky';

export const EVENT_LABELS = {
  dawn: '푸른 새벽', sunrise: '해 뜸', morningGoldenEnd: '아침빛 끝', noon: '한낮',
  eveningGoldenStart: '저녁빛 시작', sunset: '해 짐', dusk: '어두워짐',
} as const;
export type EventKey = keyof typeof EVENT_LABELS;

export interface LightEvent { key: EventKey; label: string; minute: number }

/** 그날 일어나는 빛의 사건을 시각 순서로 */
export function eventsOf(dateKey: string, place: Place): LightEvent[] {
  const day = sunDay(dateKey, place.lat, place.lng);
  return (Object.keys(EVENT_LABELS) as EventKey[])
    .flatMap((key) => { const minute = day[key]; return minute === null ? [] : [{ key, label: EVENT_LABELS[key], minute }]; })
    .sort((a, b) => a.minute - b.minute);
}

/** 다음 사건과 남은 초. 오늘 것이 다 지났으면 내일 첫 사건 */
export function nextEvent(events: readonly LightEvent[], tomorrow: readonly LightEvent[], secondOfDay: number): { event: LightEvent; seconds: number } | null {
  const today = events.find((e) => e.minute * 60 > secondOfDay);
  if (today) return { event: today, seconds: today.minute * 60 - secondOfDay };
  const first = tomorrow[0];
  return first ? { event: first, seconds: (first.minute + 1440) * 60 - secondOfDay } : null;
}

export const PHASE_LABELS: Record<LightPhase, string> = { night: '밤', blue: '푸른 시간', golden: '낮은 빛', day: '낮' };

export interface Reading {
  dateKey: string;
  minutes: number;
  seconds: number;
  altitude: number;
  azimuth: number;
  shadow: number | null;
  phase: LightPhase;
}

export function readSun(utcMs: number, place: Place): Reading {
  const { altitude, azimuth } = sunPosition(utcMs, place.lat, place.lng);
  return { ...utcToKst(utcMs), altitude, azimuth, shadow: shadowRatio(altitude), phase: lightPhase(altitude) };
}

/** 하루를 15분씩 96칸으로 나눈 해 높이 */
export function dayCurve(dateKey: string, place: Place): number[] {
  return Array.from({ length: 96 }, (_, i) => sunPosition(kstToUtc(dateKey, i * 15 + 7.5), place.lat, place.lng).altitude);
}

/** 그해 날마다의 낮 길이(시간)와 오늘이 몇 번째 날인지 */
export function yearOfDays(dateKey: string, place: Place): { hours: number[]; today: number } {
  const year = Number(dateKey.slice(0, 4));
  const start = Date.UTC(year, 0, 1);
  const count = Math.round((Date.UTC(year + 1, 0, 1) - start) / 86400000);
  const hours = Array.from({ length: count }, (_, i) => dayLengthHours(start + i * 86400000 + 3 * 3600000, place.lat));
  return { hours, today: Math.round((Date.parse(`${dateKey}T00:00:00Z`) - start) / 86400000) };
}

export function shiftDate(dateKey: string, days: number): string {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

type Rgb = readonly [number, number, number];
/** 해 높이마다의 빛 색. 사이는 이어서 칠한다 */
const LIGHT_STOPS: readonly { at: number; rgb: Rgb }[] = [
  { at: -18, rgb: [9, 10, 16] }, { at: -9, rgb: [20, 32, 62] }, { at: -4, rgb: [48, 66, 112] },
  { at: -0.8, rgb: [122, 84, 96] }, { at: 2, rgb: [214, 122, 66] }, { at: 6, rgb: [236, 180, 104] },
  { at: 15, rgb: [240, 222, 186] }, { at: 40, rgb: [236, 238, 234] },
];

export function lightColor(altitude: number): Rgb {
  const last = LIGHT_STOPS.length - 1;
  const i = LIGHT_STOPS.findIndex((s) => s.at >= altitude);
  const hi = LIGHT_STOPS[i === -1 ? last : i]!;
  const lo = LIGHT_STOPS[i === -1 ? last : Math.max(0, i - 1)]!;
  const t = hi.at === lo.at ? 0 : (altitude - lo.at) / (hi.at - lo.at);
  const mix = (k: 0 | 1 | 2) => Math.round(lo.rgb[k] + (hi.rgb[k] - lo.rgb[k]) * t);
  return [mix(0), mix(1), mix(2)];
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * 그 빛 위에서 더 잘 읽히는 글자색. 전시실의 잉크·종이 색은 중간 밝기에서 대비가 4.1:1까지 떨어져서
 * 이 화면만 순수한 검정·흰색을 쓴다(어느 빛에서도 4.5:1 이상 — reading.test.ts).
 */
export const BLACK: Rgb = [0, 0, 0];
export const WHITE: Rgb = [255, 255, 255];
export const inkOn = (rgb: Rgb): 'black' | 'white' => (contrast(rgb, BLACK) >= contrast(rgb, WHITE) ? 'black' : 'white');
