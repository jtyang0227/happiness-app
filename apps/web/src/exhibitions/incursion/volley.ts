/** 두 서울이 주고받는 로켓·폭발·전투기의 시간표. three.js 없이 돌아가는 부분만(단위 테스트 대상). 자리는 방의 (x, z), 시각은 `momentAt().clock` */
import { NAMSAN, namsan } from './city';
import { skyAt } from './planet';
import { LAND, TOUCH } from './walk';

export interface Shot {
  /** 0 = 아래에서 위로, 1 = 위에서 아래로 */
  from: 0 | 1;
  a: [x: number, z: number];
  b: [x: number, z: number];
  start: number;
  span: number;
  /** 연기 한 뭉치의 크기. 0이면 가는 줄만 남긴다(먼 곳) */
  wide: number;
  /** 휘는 자리 — 옆으로 얼마나 간 뒤 꺾이는가, 그때의 높이 */
  bend: number;
  lift: number;
  /** 위쪽 끝의 높이 — 아래에서 쏘면 닿을 때, 위에서 쏘면 떠날 때 머리 위 땅의 높이 */
  top: number;
}

export interface Burst {
  x: number;
  z: number;
  side: 0 | 1;
  time: number;
  size: number;
}

/** 전투기 — 자리는 시작 + 속도 × 시간 + 휨 × 시간² */
export interface Jet {
  start: number;
  span: number;
  at: [number, number, number];
  go: [number, number, number];
  curve: [number, number, number];
  size: number;
}

function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 두 도시의 탑 끝이 만나는 자리 */
export const HEART = { x: -NAMSAN.u, z: -NAMSAN.v };

function plan() {
  const rand = dice(41);
  const list: Omit<Shot, 'top'>[] = [];
  // 양옆에서 솟아 가운데로 호를 그리며 건너가는 로켓 — 떨어지는 지구가 구름을 뚫고 나올 때, 먼저 아래에서 쏘아 올린다
  for (let k = 0; k < 24; k += 1) {
    const side = k % 2 ? 1 : -1;
    const z = 130 + 190 * rand();
    list.push({
      from: k < 7 || k % 5 < 3 ? 0 : 1,
      a: [side * z * (0.5 + 0.75 * rand()), -z],
      b: [-side * (-30 + 170 * rand()), -(z + 30 + 170 * rand())],
      start: 10 + k * 2.1 + rand() * 1.1,
      span: 6.5 + 3 * rand(),
      wide: 5 + 3.6 * rand() * (z / 320),
      bend: 0.16 + 0.24 * rand(),
      lift: 0.66 + 0.26 * rand(),
    });
  }
  // 먼 하늘의 가는 줄
  for (let k = 0; k < 36; k += 1) {
    const side = rand() < 0.5 ? 1 : -1;
    list.push({
      from: rand() < 0.5 || k < 12 ? 0 : 1,
      a: [side * (60 + 620 * rand()), -(480 + 330 * rand())],
      b: [(rand() - 0.5) * 700, -(480 + 330 * rand())],
      start: 8 + (54 * (k + rand())) / 36,
      span: 9 + 5 * rand(),
      wide: 0,
      bend: 0.1 + 0.3 * rand(),
      lift: 0.6 + 0.35 * rand(),
    });
  }
  // 발사 — 가까운 거리에서 한꺼번에 곧게 솟고, 위에서도 내려온다
  for (let k = 0; k < 20; k += 1) {
    const from = k < 13 ? 0 : 1;
    // 가운데는 비워 두 탑이 가려지지 않게
    const row = k < 13 ? -1 + k / 6 : -1 + (k - 13) / 3;
    const x = (row < 0 ? -1 : 1) * (38 + 120 * Math.abs(row)) + 14 * (rand() - 0.5);
    const z = -(92 + 190 * rand());
    // 산 위에서는 쏘지 않는다
    const far = namsan(x, -z) > 1 ? -(88 + 36 * rand()) : z;
    list.push({
      from,
      a: [x, far],
      b: [x + 40 * (rand() - 0.5), far - 20 - 30 * rand()],
      start: (from ? 47.5 : 43) + 8.5 * rand(),
      span: 5.2 + 1.8 * rand(),
      wide: 9 + 1.6 * rand(),
      bend: 0.02,
      lift: 0.55,
    });
  }
  return list.map((s) => ({ ...s, top: skyAt(s.from ? s.start : s.start + s.span) }));
}

export const SHOTS = plan();

/** 폭발 — 로켓이 닿은 자리마다 하나, 그리고 도시 곳곳에서 */
export const BURSTS: Burst[] = (() => {
  const rand = dice(97);
  const hits: Burst[] = SHOTS.map((s) => ({
    x: s.b[0], z: s.b[1], side: s.from ? 0 : 1, time: s.start + s.span, size: s.wide ? 11 + 1.6 * s.wide * rand() : 9 + 7 * rand(),
  }));
  for (let k = 0; k < 26; k += 1) {
    const time = 18 + k * 1.86 + 1.4 * rand();
    // 위쪽은 건물이 보일 만큼 내려온 뒤에
    hits.push({ x: (rand() < 0.5 ? -1 : 1) * (62 + 230 * rand()), z: -(130 + 330 * rand()), side: rand() < 0.5 || time < 28 ? 0 : 1, time, size: 10 + 12 * rand() });
  }
  return hits.filter((b) => b.time < TOUCH + 3);
})();

/** 늘 타오르는 곳 — 연기 기둥이 선다 */
export const PYRES: Burst[] = (() => {
  const rand = dice(5);
  return Array.from({ length: 16 }, (_, k) => ({
    x: (k % 4 < 2 ? -1 : 1) * (75 + 290 * rand()), z: -(120 + 400 * rand()), side: (k % 2) as 0 | 1, time: 0, size: 7 + 8 * rand(),
  }));
})();

export const JETS: Jet[] = [
  // 멀리 두 대가 나란히 탑 앞을 가로지른다
  { start: 7, span: 9, at: [-330, 58, -300], go: [74, 0.5, 2], curve: [0, -0.35, 1.1], size: 11 },
  { start: 7.5, span: 9, at: [-346, 51, -316], go: [74, 0.5, 2], curve: [0, -0.35, 1.1], size: 11 },
  // 지붕 위를 낮게 스쳐 지나간다
  { start: 34, span: 6, at: [-250, 74, -330], go: [78, -13, 66], curve: [1.2, 1.1, 0], size: 9 },
  // 포화 사이로 산을 돌아 나간다
  { start: 48, span: 9, at: [300, 40, -210], go: [-70, 3, -8], curve: [0, 0.3, -2.2], size: 11 },
  { start: 48.9, span: 9, at: [316, 49, -196], go: [-70, 3, -8], curve: [0, 0.3, -2.2], size: 11 },
];

export interface Light {
  x: number; y: number; z: number; power: number;
}

const flash = (age: number) => (age < 0 ? 0 : Math.min(1, age / 0.18) * Math.exp(-age * 0.85));

/** 지금 가장 밝은 폭발 — 건물과 연기를 비추는 데 쓴다 */
export function lights(clock: number, sky: number, count = 6): Light[] {
  const all: Light[] = [];
  const put = (x: number, z: number, side: number, up: number, power: number) => {
    if (power > 0.02) all.push({ x, z, y: side ? sky - up : LAND + up, power });
  };
  BURSTS.forEach((b) => put(b.x, b.z, b.side, b.size * 0.8, flash(clock - b.time) * b.size * 0.5));
  // 솟아오르는 로켓의 불꽃도 둘레를 비춘다
  SHOTS.forEach((s) => {
    const t = (clock - s.start) / s.span;
    if (s.wide < 9 || t < 0 || t > 0.6) return;
    put(s.a[0], s.a[1], s.from, 6 + t * 60, 3.4 * Math.min(1, t * 8) * (1 - t / 0.6));
  });
  const near = (l: Light) => l.power / (1 + (l.x ** 2 + l.z ** 2) / 90000);
  all.sort((p, q) => near(q) - near(p));
  while (all.length < count) all.push({ x: 0, y: 999, z: 0, power: 0 });
  return all.slice(0, count);
}
