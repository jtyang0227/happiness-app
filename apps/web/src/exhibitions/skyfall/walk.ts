/** 내려오는 지구 — 걷기 셈·땅 모양·시간표. three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';

/** 호숫가 땅이 물보다 조금 높아 눈높이도 그만큼 높다 */
export const EYE = 2;
export const SPEED = 1.4;
/** 지구가 나타나 내려와 부딪히고, 빛이 걷혀 다시 호수로 돌아오는 한 바퀴(초) */
export const CYCLE = 96;
export const START = 8;
/** 걸을 수 있는 좌우 끝과 뒤 끝 */
export const SIDE = 10;
export const BACK = 14;
/** 물가에서 이만큼은 떨어져 걷는다 */
const DRY = 0.5;

export interface Block extends Spot {
  r: number;
}

/** 벚나무 — turn은 돌린 각, size는 크기. 첫 나무가 들어설 때 왼쪽에 보인다 */
export const TREES = [
  { x: -5.1, z: 3.2, turn: 0, size: 1 },
  { x: 8.4, z: 11.5, turn: 2.4, size: 0.92 },
  { x: -8.2, z: 11.8, turn: 4.1, size: 1.08 },
];
export const BENCH = { x: -0.35, z: 4.6, turn: 0.12 };
export const BLOCKS: Block[] = [...TREES.map((t) => ({ x: t.x, z: t.z, r: 0.55 * t.size })), { x: BENCH.x, z: BENCH.z, r: 0.85 }];

/** 물가의 줄 — z가 이보다 크면 땅 */
export function shore(x: number) {
  return 2.6 + 1.1 * Math.sin(x * 0.22 + 0.6) - (x < -1 ? (-1 - x) ** 1.25 * 0.62 : 0) + (x > 3 ? (x - 3) * 0.45 : 0);
}

/** 땅의 높이(m) — 물 위가 0 */
export function height(x: number, z: number) {
  const d = z - shore(x);
  return d < 0 ? d * 0.35 - 0.02 : Math.min(0.62, 0.16 * d ** 0.75) + 0.05 * Math.sin(x * 1.7 + z) * Math.min(1, d);
}

export function keepInside(x: number, z: number): Spot {
  let at = { x: Math.max(-SIDE, Math.min(SIDE, x)), z };
  for (const b of BLOCKS) {
    const dx = at.x - b.x;
    const dz = at.z - b.z;
    const d = Math.hypot(dx, dz);
    if (d < b.r) at = d < 1e-6 ? { x: b.x, z: b.z + b.r } : { x: b.x + (dx / d) * b.r, z: b.z + (dz / d) * b.r };
  }
  at.x = Math.max(-SIDE, Math.min(SIDE, at.x));
  at.z = Math.max(shore(at.x) + DRY, Math.min(BACK, at.z));
  return at;
}

export function onFloor(x: number, z: number) {
  return Math.abs(x) <= SIDE && z >= shore(x) + DRY && z <= BACK;
}

export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
}

export type Stage = '나타남' | '내려옴' | '머리 위' | '충돌' | '빛';

export interface Fall {
  /** 하늘의 지구 — 방위·높이·보이는 반지름(라디안) */
  az: number; el: number; size: number;
  /** 우리를 보는 얼굴 — 경도·기울기·위도(라디안) */
  lon: number; tilt: number; lat: number;
  /** 0~1: 떠오름 · 물방울 · 떠오른 돌 · 달아오름 · 호수 너머에 닿음 · 갈라짐 · 흰빛 */
  lift: number; rain: number; rocks: number; heat: number; front: number; crack: number; white: number;
  /** 0~1: 지구 사진에서 진짜 산과 도시로 넘어간 정도 */
  near: number;
  name: Stage;
}

const KEYS = ['at', 'az', 'el', 'size', 'lon', 'tilt', 'lat', 'lift', 'rain', 'rocks', 'heat', 'front', 'crack', 'white'] as const;
/** 시간표 — 줄마다 한 순간. 90초의 흰빛 속에서 처음 하늘로 돌아간다 */
const TABLE = [
  [0, 0.12, 0.62, 0.11, 2, 0.2, 0.42, 0, 0, 0, 0, 0, 0, 0],
  [14, 0.12, 0.63, 0.16, 2.04, 0.2, 0.42, 0, 0, 0, 0, 0, 0, 0],
  [28, 0.1, 0.74, 0.42, 2.12, 0.2, 0.44, 0.15, 0, 0, 0, 0, 0, 0],
  [40, 0.08, 0.95, 0.82, 2.2, 0.2, 0.55, 0.4, 0.15, 0.05, 0, 0, 0, 0],
  [52, 0.06, 1.12, 1.06, 2.24, 0.2, 0.66, 0.75, 0.6, 0.25, 0.1, 0, 0, 0],
  [63, 0.05, 1.17, 1.16, 2.26, 0.2, 0.64, 1, 0.9, 0.6, 0.55, 0.25, 0.05, 0],
  [71, 0.04, 1.13, 1.19, 2.27, 0.2, 0.62, 1, 1, 0.85, 0.9, 0.85, 0.45, 0],
  [80, 0.04, 1.11, 1.205, 2.28, 0.2, 0.6, 1, 1, 1, 1, 1, 0.9, 0.05],
  [88, 0.04, 1.1, 1.215, 2.29, 0.2, 0.59, 1, 1, 1, 1, 1, 1, 1],
];
const TURN = 90;

/** 곡선의 기울기 — 줄 사이에서 넘치지 않고 멈칫거리지도 않게(단조 3차) */
const SLOPES = TABLE.map((_, i) => KEYS.map((__, k) => {
  if (i === 0 || i === TABLE.length - 1) return 0;
  const a = (TABLE[i][k] - TABLE[i - 1][k]) / (TABLE[i][0] - TABLE[i - 1][0]);
  const b = (TABLE[i + 1][k] - TABLE[i][k]) / (TABLE[i + 1][0] - TABLE[i][0]);
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
}));

function between(t: number, k: number) {
  const i = Math.max(0, TABLE.findIndex((row, n) => n === TABLE.length - 1 || t < TABLE[n + 1][0]));
  if (i === TABLE.length - 1) return TABLE[i][k];
  const h = TABLE[i + 1][0] - TABLE[i][0];
  const s = (t - TABLE[i][0]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * TABLE[i][k] + (s3 - 2 * s2 + s) * h * SLOPES[i][k]
    + (3 * s2 - 2 * s3) * TABLE[i + 1][k] + (s3 - s2) * h * SLOPES[i + 1][k];
}

/** 방의 시각에 맞는 하늘 */
export function fallAt(seconds: number): Fall {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  const back = t >= TURN;
  const v = (k: number) => between(back ? 0 : t, k);
  const name: Stage = t < 24 ? '나타남' : t < 46 ? '내려옴' : t < 63 ? '머리 위' : t < 82 ? '충돌' : '빛';
  const clear = Math.min(1, (t - TURN) / (CYCLE - TURN));
  const close = Math.max(0, Math.min(1, (v(3) - 0.42) / 0.34));
  return {
    near: close * close * (3 - 2 * close), az: v(1), el: v(2), size: v(3), lon: v(4), tilt: v(5), lat: v(6), lift: v(7), rain: v(8), rocks: v(9),
    heat: v(10), front: v(11), crack: v(12), white: back ? 1 - clear * clear * (3 - 2 * clear) : v(13), name,
  };
}

/** 자동 관람의 길 — 호숫가를 느리게 오가고, 부딪힐 때는 넓게 보이는 자리에 선다 */
export function tourSpot(seconds: number): Spot {
  const a = (seconds / CYCLE) * Math.PI * 2;
  return { x: 0.9 - 1.9 * Math.sin(a), z: 9.3 - 1.4 * Math.cos(a + 0.5) };
}
