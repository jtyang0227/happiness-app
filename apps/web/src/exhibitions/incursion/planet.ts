/**
 * 또 하나의 지구 — 저녁 하늘 멀리 떠 있다가 아주 천천히 떨어져, 머리 위에 거꾸로 매달린 서울이 된다. three.js 없이 돌아가는 부분만(단위 테스트 대상).
 * 겉은 반지름 GLOBE의 공이다. 남산이 놓인 자리(발)에서 잰 거리와 방향이 그대로 도시의 (u, v)로 이어진다.
 */
import { NAMSAN } from './city';

/** 공의 반지름(길이 1 ≈ 5m인 도시의 자로) */
export const GLOBE = 12000;
/** 멀리서 보는 지도의 자 — 위도 1도의 길이. 한반도가 공의 앞면을 채우도록 부풀렸다 */
export const DEGREE = 1880;
/** 지도 한 장이 덮는 폭 */
export const SPAN = 42000;

type Row = [clock: number, value: number];
type V3 = [number, number, number];

const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 표의 줄 사이를 멈칫거리지도 넘치지도 않게 잇는다 */
export function smooth(rows: Row[], t: number) {
  const n = rows.length;
  const i = Math.max(0, Math.min(n - 2, rows.findIndex((_, k) => k === n - 2 || t < rows[k + 1][0])));
  const slope = (k: number) => {
    if (k === 0 || k === n - 1) return 0;
    const a = (rows[k][1] - rows[k - 1][1]) / (rows[k][0] - rows[k - 1][0]);
    const b = (rows[k + 1][1] - rows[k][1]) / (rows[k + 1][0] - rows[k][0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = rows[i + 1][0] - rows[i][0];
  const s = Math.max(0, Math.min(1, (t - rows[i][0]) / h));
  return (1 + 2 * s) * (1 - s) ** 2 * rows[i][1] + s * (1 - s) ** 2 * h * slope(i)
    + s * s * (3 - 2 * s) * rows[i + 1][1] + s * s * (s - 1) * h * slope(i + 1);
}

/** 가장 가까운 겉까지의 거리 — 로그로 이어 멀 때는 겨우 알아챌 만큼, 다가올수록 자라는 것이 보이게 */
const HEIGHT: Row[] = [[-30, 41500], [-20, 31500], [-12, 22600], [-4, 14000], [3, 7900], [9, 4300], [15, 2080], [20, 1050], [25, 558], [30, 324], [36, 217], [42, 172.6], [48, 160.4], [56, 151.8], [64, 148.6], [76, 138.2], [90, 131.2]]
  .map(([c, h]) => [c, Math.log(h)] as Row);
/** 아래 가장자리가 지평선에서 뜬 각(도) */
const LIMB: Row[] = [[-30, 18.6], [-20, 16.4], [-12, 14.2], [-4, 12.2], [3, 11], [12, 10.2], [24, 9.8], [34, 9.5], [42, 8.4]];
/** 관람객이 보는 그쪽 남산의 높이(도)와 옆으로 비낀 각(도, 오른쪽이 양수) */
const FOOT: Row[] = [[-30, 33.5], [-20, 34.2], [-12, 35.6], [-4, 37.4], [6, 39.6], [16, 41.2], [27, 41.4], [36, 39.2]];
const ASIDE: Row[] = [[-30, 7.4], [-12, 5.6], [0, 3.4], [14, 1], [26, 0], [40, 0]];
/** 기울어 있다가 천천히 바로 선다(도) */
const LEAN: Row[] = [[-30, 26], [-10, 17], [4, 8], [18, 2], [28, 0], [40, 0]];

/** 해가 그쪽 지구의 바로 뒤에서 비낀 각(도) — 작을수록 초승달이 가늘다. 다가올수록 이쪽을 보는 겉은 깊은 밤이 된다 */
const SHADE: Row[] = [[-30, 54], [-14, 52], [-2, 48], [7, 44], [16, 41], [24, 40], [40, 40]];

/** 지붕 가운데에 선 관람객의 눈 — 하늘에서의 자리는 여기를 기준으로 셈한다 */
const EYE: V3 = [0, 1.7, 4.2];
const rad = Math.PI / 180;
const toward = (up: number, aside: number): V3 => [Math.sin(aside) * Math.cos(up), Math.sin(up), -Math.cos(aside) * Math.cos(up)];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 머리 위 땅의 높이(다 내려온 뒤에는 남산이 놓인 자리의 높이) */
export const skyAt = (clock: number) => Math.exp(smooth(HEIGHT, clock)) - 1.2;

export interface Pose {
  /** 관람객에게서 가장 가까운 겉까지 */
  height: number;
  /** 멀리 떠 있는 정도 · 하늘이 열린 정도 · 거꾸로 선 서울이 건물로 드러난 정도 */
  away: number; open: number; city: number;
  /** 그쪽 구름이 짙어진 정도 — 건물이 드러나기 전에 구름이 먼저 닿는다 */
  veil: number;
  /** 그쪽 구름이 뜬 높이 — 멀리서는 겉에 붙어 보이고, 다가오면 겉과 어긋나 움직일 만큼 떠 있다 */
  lift: number;
  /** 아래 서울을 덮어 오는 그늘의 앞까지 — 먼 곳부터 어두워진다 */
  shade: number;
  /** 또 하나의 지구를 비추는 해의 방향 — 지평선 너머에서 아랫배를 비춘다 */
  sun: V3;
  /** 그쪽 남산이 놓인 자리 */
  foot: V3;
  /** 공의 가운데 */
  core: V3;
  /** 공의 자리(남산이 맨 아래) → 방의 자리. 세로줄 셋 */
  turn: [V3, V3, V3];
}

/** 장면의 시계(`walk.ts` momentAt().clock)에 맞는 자리 */
export function poseAt(clock: number): Pose {
  const height = skyAt(clock) + 1.2;
  const near: V3 = [0, height - 1.2 + GLOBE, -NAMSAN.v];
  const k = ease(24, 36, clock);
  let core = near;
  let down: V3 = [0, -1, 0];
  if (k < 1) {
    const up = smooth(LIMB, clock) * rad + Math.asin(GLOBE / (GLOBE + height));
    const aside = smooth(ASIDE, clock) * rad;
    const c = toward(up, aside).map((x, i) => EYE[i] + x * (GLOBE + height)) as V3;
    // 정해 둔 높이로 본 줄이 공에 닿는 자리에 남산을 놓는다
    const ray = toward(smooth(FOOT, clock) * rad, aside);
    const b = -dot(ray, [c[0] - EYE[0], c[1] - EYE[1], c[2] - EYE[2]]);
    const t = (height * (2 * GLOBE + height)) / (-b + Math.sqrt(Math.max(0, b * b - height * (2 * GLOBE + height))));
    const far = unit([EYE[0] + ray[0] * t - c[0], EYE[1] + ray[1] * t - c[1], EYE[2] + ray[2] * t - c[2]]);
    core = [0, 1, 2].map((i) => c[i] + (near[i] - c[i]) * k) as V3;
    down = unit([0, 1, 2].map((i) => far[i] + ((i === 1 ? -1 : 0) - far[i]) * k) as V3);
  }
  // 맨 아래(0,−1,0)를 down으로 옮기는 가장 짧은 돌림, 그다음 down을 축으로 기울임
  const axis = cross([0, -1, 0], down);
  const s = Math.hypot(...axis);
  const cosine = -down[1];
  const spin = (v: V3, n: V3, c: number, sn: number): V3 => {
    const x = cross(n, v);
    const d = dot(n, v) * (1 - c);
    return [v[0] * c + x[0] * sn + n[0] * d, v[1] * c + x[1] * sn + n[1] * d, v[2] * c + x[2] * sn + n[2] * d];
  };
  const lean = smooth(LEAN, clock) * rad;
  const turn = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((v) => {
    const w = s > 1e-9 ? spin(v, unit(axis), cosine, s) : v;
    return lean ? spin(w, down, Math.cos(lean), Math.sin(lean)) : w;
  }) as [V3, V3, V3];
  const between = (a: number, b: number) => ease(Math.log(a), Math.log(b), Math.log(height));
  const open = between(900, 7000);
  const gaze = unit([core[0] - EYE[0], core[1] - EYE[1], core[2] - EYE[2]]);
  const low: V3 = [0.16, 0.05, -1];
  const under = unit(low.map((x, i) => x - gaze[i] * dot(low, gaze)) as V3);
  const back = smooth(SHADE, clock) * rad;
  const sun = gaze.map((x, i) => x * Math.cos(back) + under[i] * Math.sin(back)) as V3;
  return {
    height, away: between(230, 1900), open, city: 1 - between(950, 2500), veil: (1 - between(1900, 5600)) * between(420, 760), lift: 460 - 370 * between(2600, 9000), shade: 1500 - 1900 * ease(-12, 15, clock), sun, core, foot: [0, 1, 2].map((i) => core[i] + down[i] * GLOBE) as V3, turn };
}

/** 떨어져 나온 조각 — 그쪽 지구의 아랫배에서 떨어져 우리 하늘에서 타 없어진다. 다가올수록 잦고 굵다 */
export interface Shard {
  from: V3;
  to: V3;
  start: number;
  span: number;
  size: number;
  rand: number;
}
export const SHARDS: Shard[] = (() => {
  let s = 71;
  const rand = () => {
    s = (Math.imul(s, 48271) >>> 0) % 2147483647;
    return s / 2147483647;
  };
  const list: Shard[] = [];
  let clock = -25;
  while (clock < 40) {
    const near = ease(-20, 18, clock);
    const { core, height } = poseAt(clock);
    const gaze = unit([core[0] - EYE[0], core[1] - EYE[1], core[2] - EYE[2]]);
    const up = Math.asin(gaze[1]) - Math.asin(GLOBE / (GLOBE + height)) * (0.35 + 0.6 * rand());
    const side = Math.atan2(gaze[0], -gaze[2]) + (rand() - 0.5) * (0.5 + 1.1 * near);
    const far = 760 + 620 * rand();
    // 거의 곧게 떨어지되, 옆으로 벗어난 조각은 그만큼 바깥으로 비껴간다
    const top = Math.min(up, 0.72);
    const aside = side * (0.16 + 0.3 * rand()) + (rand() - 0.5) * 0.12;
    const place = (e: number, a: number, d: number) => toward(e, a).map((x, i) => EYE[i] + x * d) as V3;
    list.push({
      from: place(top, side, far * 1.25), to: place(Math.max(0.03, top - 0.2 - 0.3 * rand()), side + aside, far * 0.9),
      start: clock, span: 2 + 2.4 * rand(), size: (0.55 + 0.9 * rand() ** 2) * (0.75 + 1.1 * near), rand: rand(),
    });
    clock += (1.7 - 1.05 * near) * (0.45 + 1.1 * rand());
  }
  return list;
})();

/** 재가 떠오르는 빠르기(초마다 m) — 내려앉다가, 두 땅의 끌어당김이 비기면 멈추고, 거꾸로 오른다 */
const FLOAT: Row[] = [[-30, -0.62], [2, -0.5], [13, -0.06], [18, 0.02], [32, 0.5], [60, 1.3], [90, 1.5]];
export const floatAt = (clock: number) => smooth(FLOAT, clock);

/** 땅울림이 오는 순간(시계)과 크기 — 다가올수록 잦고 크다 */
export const RUMBLES: Row[] = [[-15, 0.16], [-5, 0.24], [3, 0.32], [9, 0.4], [14, 0.5], [18.5, 0.58], [23, 0.5], [29, 0.36]];
/** 땅울림에 지붕이 떨리는 폭(m) — 2cm를 넘지 않는다 */
export function trembleAt(clock: number) {
  return RUMBLES.reduce((sum, [t, loud]) => {
    const age = clock - t;
    if (age <= 0 || age > 5) return sum;
    return sum + loud * 0.024 * Math.min(1, age / 0.5) * Math.exp(-age * 0.9) * Math.sin(age * 41) * Math.sin(age * 13.7 + 1);
  }, 0);
}

/** 경도·위도 → 남산에서 잰 도시의 자리 (u = 서쪽, v = 남쪽) */
export function onChart(lon: number, lat: number): [number, number] {
  return [-(lon - 126.99) * Math.cos(37.2 * rad) * DEGREE, NAMSAN.v - (lat - 37.55) * DEGREE];
}

/** 해안선 — 널리 알려진 생김새를 따라 손으로 옮긴 [경도, 위도]. 잔 굴곡은 셰이더가 더한다 */
const LAND: number[][] = [
  // 대륙과 한반도 — 남쪽 바닷가에서 시작해 북쪽으로
  [100, 22, 112, 21.7, 114.3, 22.4, 116.7, 23.3, 118.1, 24.4, 119.6, 25.9, 120.4, 27.2, 121.2, 28.3, 121.9, 29.3, 121.9, 30, 120.9, 30.3, 121.9, 30.9, 121.8, 31.7, 120.9, 32.7, 120.3, 34.2,
    119.3, 34.9, 120.3, 36, 121.4, 36.7, 122.5, 37, 122.7, 37.4, 121.4, 37.6, 120.7, 37.8, 119.8, 37.2, 119, 37.4, 118.3, 38.1, 117.7, 38.9, 118.9, 39.1, 119.7, 40, 121, 40.8, 122.1, 40.6,
    121.5, 39.6, 121.1, 38.8, 122.2, 39.2, 123.4, 39.7, 124.3, 39.9, 124.7, 39.6, 125.3, 39.4, 125.2, 38.7, 124.7, 38.2, 125.2, 37.8, 125.8, 37.9, 126.3, 37.7, 126.6, 37.4, 126.7, 37, 126.2, 36.8,
    126.5, 36.4, 126.6, 35.9, 126.4, 35.5, 126.3, 35, 126.2, 34.6, 126.6, 34.3, 127.3, 34.5, 127.8, 34.7, 128.5, 34.8, 129.05, 35.1, 129.4, 35.5, 129.55, 36.05, 129.4, 36.8, 129.2, 37.3, 128.7, 38.1,
    128.3, 38.7, 127.5, 39.2, 127.6, 39.8, 128.6, 40.1, 129.2, 40.6, 129.7, 40.9, 129.7, 41.6, 130.3, 42.2, 130.9, 42.5, 131.9, 43.2, 133, 42.8, 135.4, 44.3, 138.2, 46.7, 140.3, 48.8, 140.6, 51, 141.3, 53, 100, 53],
  // 제주, 울릉도, 독도, 거제와 남해
  [126.15, 33.35, 126.55, 33.53, 126.95, 33.47, 126.88, 33.3, 126.5, 33.2, 126.2, 33.22],
  [130.8, 37.45, 130.88, 37.55, 130.95, 37.5, 130.9, 37.43],
  [131.84, 37.22, 131.87, 37.26, 131.9, 37.24, 131.87, 37.21],
  // 규슈, 시코쿠, 혼슈, 홋카이도
  [130.9, 33.9, 131.7, 33.6, 131.9, 32.8, 131.4, 31.5, 130.7, 31, 130.2, 31.3, 130.2, 32.1, 129.7, 32.7, 129.6, 33.3, 130.3, 33.6],
  [132.1, 33.4, 132.8, 34, 134, 34.35, 134.7, 34.1, 134.2, 33.3, 133.6, 33.5, 133, 32.75, 132.5, 33],
  [130.9, 34, 130.9, 34.4, 132, 34.9, 133, 35.6, 134.3, 35.6, 135.6, 35.6, 136, 36.1, 136.8, 36.9, 136.8, 37.4, 137.3, 37.5, 137.1, 36.8, 138.5, 37.3, 139.4, 38.2, 140, 39.5, 139.9, 40.6, 140.4, 41.2,
    141.4, 41.4, 141.5, 40.5, 142, 39.6, 141.5, 38.3, 140.9, 37.8, 140.9, 36.9, 140.6, 36.2, 140.8, 35.7, 139.9, 35, 139.7, 35.6, 139.1, 35.1, 138.8, 34.6, 138.2, 34.6, 137, 34.6, 136.8, 35, 136.3, 34.2,
    135.8, 33.5, 135.1, 34.2, 135.2, 34.7, 134, 34.6, 132.5, 34.3, 131.7, 33.95],
  [140.1, 41.5, 140.4, 42.6, 141.4, 43.3, 141.7, 45.4, 143.5, 44.2, 145.3, 44.2, 145.3, 43.2, 143.3, 42, 141, 42.5, 141.1, 41.8],
  // 쓰시마, 타이완, 사할린
  [129.2, 34.1, 129.3, 34.7, 129.5, 34.6, 129.35, 34.1],
  [120.1, 23, 121, 25, 121.9, 25.1, 121.5, 24, 120.9, 22, 120.4, 22.5],
  [142, 46, 142.2, 49, 142.2, 54, 143.2, 53, 143.3, 49.3, 144.5, 48.8, 143, 46.7],
];

/** 도시 [경도, 위도, 밝기, 번진 폭(위도 1도 = 1)] */
const TOWNS: number[][] = [
  [126.98, 37.56, 1, 0.3], [126.7, 37.46, 0.75, 0.16], [127.02, 37.27, 0.8, 0.2], [127.1, 37.0, 0.5, 0.14], [126.85, 37.7, 0.45, 0.12], [127.15, 36.81, 0.5, 0.1], [127.49, 36.64, 0.5, 0.1], [127.38, 36.35, 0.8, 0.13],
  [128.6, 35.87, 0.95, 0.15], [128.34, 36.12, 0.45, 0.08], [129.06, 35.16, 1, 0.15], [128.68, 35.23, 0.65, 0.12], [129.31, 35.54, 0.8, 0.11], [129.36, 36.03, 0.6, 0.08], [126.85, 35.16, 0.8, 0.12], [127.1, 35.82, 0.6, 0.1],
  [126.72, 35.96, 0.45, 0.08], [127.66, 34.76, 0.55, 0.09], [126.4, 34.8, 0.4, 0.07], [127.73, 37.88, 0.4, 0.07], [127.95, 37.34, 0.4, 0.07], [128.9, 37.75, 0.45, 0.07], [128.59, 38.2, 0.3, 0.05], [129.17, 37.5, 0.35, 0.06],
  [128.73, 36.57, 0.3, 0.06], [127.92, 36.97, 0.3, 0.06], [128.1, 35.18, 0.4, 0.07], [126.5, 33.5, 0.55, 0.07], [126.56, 33.25, 0.35, 0.05], [130.9, 37.49, 0.12, 0.02], [126.5, 36.78, 0.35, 0.07], [127.4, 35.4, 0.2, 0.06],
  [125.75, 39.02, 0.55, 0.09], [126.55, 37.97, 0.25, 0.06], [127.54, 39.83, 0.22, 0.06], [129.78, 41.8, 0.2, 0.05], [124.4, 40.1, 0.5, 0.08], [127.44, 39.15, 0.16, 0.05], [125.4, 38.75, 0.2, 0.05], [129.2, 40.67, 0.12, 0.04],
  [123.43, 41.8, 0.85, 0.2], [121.62, 38.91, 0.8, 0.13], [125.32, 43.88, 0.75, 0.18], [126.64, 45.75, 0.75, 0.18], [126.55, 43.84, 0.45, 0.1], [129.6, 42.9, 0.35, 0.09], [131.9, 43.12, 0.6, 0.1], [122.1, 40.65, 0.4, 0.09],
  [116.4, 39.9, 1, 0.35], [117.2, 39.12, 0.95, 0.25], [118.18, 39.63, 0.6, 0.14], [114.5, 38.04, 0.7, 0.18], [117, 36.65, 0.8, 0.2], [118.05, 36.8, 0.6, 0.2], [120.38, 36.07, 0.85, 0.18], [121.39, 37.52, 0.6, 0.12], [122.1, 37.5, 0.4, 0.08],
  [121.47, 31.23, 1, 0.34], [120.6, 31.3, 0.95, 0.24], [120.3, 31.57, 0.8, 0.18], [118.8, 32.06, 0.85, 0.2], [120.15, 30.28, 0.9, 0.2], [121.55, 29.87, 0.8, 0.16], [120.65, 28, 0.7, 0.14], [119.3, 26.08, 0.7, 0.14], [118.1, 24.5, 0.8, 0.16],
  [117.2, 34.27, 0.6, 0.14], [119.2, 34.6, 0.45, 0.1], [120.16, 33.35, 0.4, 0.12], [113.65, 34.75, 0.8, 0.22], [115.65, 34.4, 0.4, 0.14], [117.3, 31.86, 0.6, 0.16], [121.5, 25.05, 0.95, 0.18], [120.7, 24.15, 0.75, 0.14], [120.3, 22.63, 0.75, 0.13],
  [130.4, 33.59, 0.9, 0.15], [130.88, 33.88, 0.75, 0.12], [129.87, 32.75, 0.45, 0.08], [130.7, 32.8, 0.55, 0.1], [130.55, 31.6, 0.5, 0.09], [131.6, 33.24, 0.45, 0.08], [131.42, 31.91, 0.35, 0.07], [132.46, 34.39, 0.75, 0.12], [133.92, 34.66, 0.6, 0.11],
  [134.05, 34.34, 0.4, 0.07], [132.77, 33.84, 0.4, 0.08], [133.53, 33.56, 0.35, 0.06], [135.5, 34.69, 1, 0.24], [135.77, 35.01, 0.75, 0.12], [135.18, 34.69, 0.8, 0.12], [136.91, 35.18, 0.95, 0.22], [136.65, 36.56, 0.5, 0.09], [137.21, 36.7, 0.45, 0.08],
  [138.38, 34.98, 0.6, 0.1], [137.73, 34.71, 0.6, 0.1], [138.18, 36.65, 0.4, 0.09], [139.02, 37.92, 0.55, 0.1], [139.7, 35.68, 1, 0.4], [140.1, 36.3, 0.6, 0.2], [140.87, 38.27, 0.65, 0.12], [140.1, 39.72, 0.35, 0.07], [141.35, 43.06, 0.7, 0.13],
  [133.05, 35.47, 0.3, 0.06], [134.24, 35.5, 0.3, 0.05], [131.47, 34.18, 0.3, 0.07], [129.7, 33.17, 0.35, 0.07],
];

/** 도시를 잇는 큰길 — TOWNS의 차례 번호 */
const ROADS = [
  [0, 2, 3, 5, 6, 7, 9, 8, 10], [7, 15, 14, 18], [15, 16, 30, 3], [0, 1, 2], [0, 19, 22], [0, 20, 21, 22], [21, 23, 13, 12, 10, 11, 26, 17, 14], [8, 13], [8, 24, 25, 20], [25, 3], [15, 31, 17], [8, 11], [7, 26],
  [0, 4, 33, 32, 36], [32, 38], [32, 37, 34, 39, 35],
  [36, 40, 42, 43], [40, 47, 41], [42, 44, 45, 46], [47, 50, 49, 48], [48, 51, 69], [49, 52, 53, 54], [53, 55, 56], [52, 66, 60, 59, 58, 57, 61, 62, 63, 64, 65], [66, 67, 68, 57], [69, 70, 66], [60, 71], [72, 73, 74],
  [79, 78, 75, 76, 80, 81], [77, 105, 75], [76, 104, 82, 83, 89, 87, 88, 90, 94, 93, 97, 98, 99, 100], [85, 84, 86], [103, 102, 104], [88, 91, 92, 96, 100], [90, 95, 96], [97, 95],
];

/** 산이 험한 곳 [경도, 위도, 세기, 폭] */
const HILLS: number[][] = [
  [128.5, 37.6, 1, 0.55], [128.9, 36.9, 0.9, 0.5], [128.1, 38.3, 1, 0.5], [127.7, 35.4, 0.95, 0.45], [128, 36.4, 0.7, 0.4], [127, 40.4, 1, 1], [128.3, 41.4, 1, 1], [126, 40.8, 0.9, 0.9], [127.3, 38.9, 0.8, 0.6], [128.9, 35.7, 0.5, 0.35],
  [126.53, 33.36, 1, 0.16], [137.6, 35.9, 1, 1], [133, 35, 0.7, 0.8], [131, 32.8, 0.8, 0.6], [133.5, 33.7, 0.8, 0.5], [136, 34, 0.7, 0.5], [140.5, 39.5, 0.8, 1], [135.5, 45.5, 0.8, 1.6], [118, 27.5, 0.8, 2], [115, 41.2, 0.8, 1.6], [117.8, 36.2, 0.6, 0.6], [130, 44.4, 0.7, 1.6],
];

/** 한 변의 점 수 */
export const CHART = 512;

/** 지도 한 장 — 빨강 땅(0.5가 물가), 초록 불빛, 파랑 산. 가운데가 남산, 오른쪽이 서쪽(+u), 아래가 남쪽(+v)이다 */
export function chart() {
  const N = CHART;
  const cell = SPAN / N;
  const toCell = (lon: number, lat: number): [number, number] => {
    const [u, v] = onChart(lon, lat);
    return [u / cell + N / 2, (v - NAMSAN.v) / cell + N / 2];
  };
  let land = new Float32Array(N * N);
  LAND.forEach((flat) => {
    const p = Array.from({ length: flat.length / 2 }, (_, i) => toCell(flat[i * 2], flat[i * 2 + 1]));
    // 작은 섬은 한 칸을 다 못 채우니 네 줄로 나눠 읽는다
    for (let y = 0; y < N; y += 1) {
      for (let k = 0; k < 4; k += 1) {
        const at = y + (k + 0.5) / 4;
        const cut: number[] = [];
        p.forEach(([ax, ay], i) => {
          const [bx, by] = p[(i + 1) % p.length];
          if (ay > at !== by > at) cut.push(ax + ((at - ay) / (by - ay)) * (bx - ax));
        });
        cut.sort((a, b) => a - b);
        for (let i = 0; i + 1 < cut.length; i += 2) {
          for (let x = Math.max(0, Math.floor(cut[i])); x <= Math.min(N - 1, Math.floor(cut[i + 1])); x += 1) {
            land[y * N + x] += 0.25 * Math.max(0, Math.min(x + 1, cut[i + 1]) - Math.max(x, cut[i]));
          }
        }
      }
    }
  });
  land = land.map((a) => Math.min(1, a));
  // 가운데의 서울은 모두 땅이다
  const near = Math.ceil(1420 / cell);
  for (let y = N / 2 - near; y < N / 2 + near; y += 1) {
    for (let x = N / 2 - near; x < N / 2 + near; x += 1) {
      const d = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) * cell;
      land[y * N + x] = Math.max(land[y * N + x], 1 - ease(1120, 1420, d));
    }
  }
  const soften = (from: Float32Array<ArrayBuffer>, step: number) => {
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        const i = y * N + x;
        out[i] = 0.25 * from[y * N + Math.max(0, x - step)] + 0.5 * from[i] + 0.25 * from[y * N + Math.min(N - 1, x + step)];
      }
    }
    const back = new Float32Array(N * N);
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) back[y * N + x] = 0.25 * out[Math.max(0, y - step) * N + x] + 0.5 * out[y * N + x] + 0.25 * out[Math.min(N - 1, y + step) * N + x];
    }
    return back;
  };
  [1, 2, 3].forEach((step) => { land = soften(land, step); });

  const light = new Float32Array(N * N);
  const high = new Float32Array(N * N);
  // 둥근 번짐 — 가로와 세로의 번짐을 따로 셈해 곱한다
  const glow = (to: Float32Array, cx: number, cy: number, r: number, power: number) => {
    const reach = Math.ceil(r * 2.6);
    const left = Math.max(0, Math.floor(cx) - reach);
    const right = Math.min(N - 1, Math.floor(cx) + reach);
    const across: number[] = [];
    for (let x = left; x <= right; x += 1) across.push(Math.exp(-(((x + 0.5 - cx) / r) ** 2)));
    for (let y = Math.max(0, Math.floor(cy) - reach); y <= Math.min(N - 1, Math.floor(cy) + reach); y += 1) {
      const row = power * Math.exp(-(((y + 0.5 - cy) / r) ** 2));
      for (let x = left; x <= right; x += 1) to[y * N + x] += row * across[x - left];
    }
  };
  TOWNS.forEach(([lon, lat, power, wide]) => {
    const [x, y] = toCell(lon, lat);
    glow(light, x, y, Math.max(0.7, (wide * DEGREE) / cell), power);
    glow(light, x, y, (wide * 2.6 * DEGREE) / cell, power * 0.16);
  });
  ROADS.forEach((path) => {
    for (let i = 1; i < path.length; i += 1) {
      const a = toCell(TOWNS[path[i - 1]][0], TOWNS[path[i - 1]][1]);
      const b = toCell(TOWNS[path[i]][0], TOWNS[path[i]][1]);
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bend = ((path[i] * 37) % 11) / 11 - 0.5;
      for (let s = 0; s <= long; s += 0.8) {
        const t = s / long;
        const off = Math.sin(t * Math.PI) * bend * 0.22;
        glow(light, a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) * off, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) * off, 0.8, 0.13);
      }
    }
  });
  HILLS.forEach(([lon, lat, power, wide]) => {
    const [x, y] = toCell(lon, lat);
    glow(high, x, y, (wide * DEGREE) / cell, power);
  });

  const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i += 1) {
    out[i * 4] = land[i] * 255;
    // 어두운 쪽이 뭉개지지 않게 제곱근으로 담는다
    out[i * 4 + 1] = Math.sqrt(Math.min(1, light[i])) * 255;
    out[i * 4 + 2] = Math.min(1, high[i]) * 255;
    out[i * 4 + 3] = 255;
  }
  return out;
}
