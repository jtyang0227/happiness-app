/** 머리 위 송파구의 건물 — 한 채를 여러 덩어리(몸통·물러난 층·옥상 설비·첨탑)로 짓는다. three.js 없이 돌아가는 부분만(단위 테스트 대상). 길이는 m */
import { HAN, ISLAND, PARK, TOWN, fromTown, groundAt, han, shoreAt, town } from './overhead';

/** 덩어리의 겉 — `overheadShaders.ts`가 같은 숫자로 칠한다 */
export const SKIN = {
  glass: 0, stone: 1, ribbon: 2, piers: 3, homes: 4, bare: 5, lamp: 6, tile: 7, deck: 8, cable: 9, tree: 10, silver: 11, blossom: 12, castle: 13, bowl: 14, vault: 15, villa: 16,
} as const;
/** loft = 롯데월드타워의 몸통(`loft()`) */
export type Shape = 'box' | 'round' | 'loft';

export interface Part {
  shape: Shape;
  /** 가운데 자리와 바닥 높이 */
  at: [u: number, v: number, base: number];
  /** 폭·깊이·높이 */
  size: [w: number, d: number, tall: number];
  /** 윗면이 아랫면의 몇 배인가 */
  top: [number, number];
  skin: number;
  /** 건물 바닥에서 이 덩어리까지의 높이 — 층의 줄이 이어지게 */
  foot: number;
  /** 한 건물은 같은 값 */
  rand: number;
}

/** 롯데월드타워가 선 자리(동, 북)와 높이. 둘레의 아파트보다 네 배 넘게 높다 */
export const LOTTE = { a: 20, b: 88, w: 13.5, tall: 90 };
/** 다리의 rand — 물 위에 서는 것은 다리뿐이다 */
export const BRIDGE = 0.31;

/**
 * 롯데월드타워의 몸통 — 위로 갈수록 붓끝처럼 부드럽게 가늘어지고, 앞뒤의 가운데 이음선이 꼭대기에서 갈라져 두 갈래가 된다.
 * 폭 1·깊이 1·높이 1(가운데가 0). uv = 벽을 따라 잰 자리(바닥에서의 길이) · 이음선까지의 거리
 */
export function loft(around: number, levels: number) {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const half = (t: number) => 0.5 * (1 - 0.6 * t ** 2.2);
  const gap = (t: number) => 0.008 + 0.07 * Math.max(0, (t - 0.87) / 0.13) ** 1.6;
  const rim = (t: number, k: number) => {
    // 바닥은 모서리가 살짝 둥근 네모, 위로 갈수록 둥글어진다
    const e = 2 / (5 - 2.2 * t);
    const f = (k - 0.5) * Math.PI;
    const r = half(t);
    const g = gap(t);
    return [g + (r - g) * Math.max(0, Math.cos(f)) ** e, r * Math.sign(f) * Math.abs(Math.sin(f)) ** e];
  };
  // 점이 모서리에 몰리지 않게 — 바닥의 둘레를 따라 고르게 나눈다
  const fine = 400;
  const walk = [0];
  for (let i = 1; i <= fine; i += 1) {
    const [x, y] = rim(0, i / fine);
    const [ox, oy] = rim(0, (i - 1) / fine);
    walk.push(walk[i - 1] + Math.hypot(x - ox, y - oy));
  }
  const long = walk[fine];
  const steps = Array.from({ length: around + 1 }, (_, i) => walk.findIndex((d) => d >= (long * i) / around - 1e-9) / fine);
  [1, -1].forEach((side) => {
    const start = position.length / 3;
    // 겉면
    for (let j = 0; j <= levels; j += 1) {
      const t = 1 - (1 - j / levels) ** 1.35;
      steps.forEach((k, i) => {
        const [x, y] = rim(t, k);
        const [ax, ay] = rim(t, Math.max(0, k - 0.012));
        const [bx, by] = rim(t, Math.min(1, k + 0.012));
        const nx = by - ay;
        const ny = ax - bx;
        const n = Math.hypot(nx, ny) || 1;
        const [ux, uy] = rim(Math.min(1, t + 0.01), k);
        position.push(x * side, y, t - 0.5);
        normal.push((nx / n) * side, ny / n, (-((ux - x) * nx + (uy - y) * ny) / n) * 100);
        uv.push((long * i) / around - long / 2, Math.min(x - gap(t), 9));
      });
    }
    const row = around + 1;
    for (let j = 0; j < levels; j += 1) {
      for (let i = 0; i < around; i += 1) {
        const q = start + j * row + i;
        index.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
      }
    }
    // 갈라진 안쪽 벽과 꼭대기
    const wall = position.length / 3;
    for (let j = 0; j <= levels; j += 1) {
      const t = 1 - (1 - j / levels) ** 1.35;
      [-1, 1].forEach((y) => {
        position.push(gap(t) * side, y * half(t), t - 0.5);
        normal.push(-side, 0, 0);
        uv.push(y * half(t), -1);
      });
      if (j) index.push(wall + j * 2 - 2, wall + j * 2 - 1, wall + j * 2, wall + j * 2 - 1, wall + j * 2 + 1, wall + j * 2);
    }
    const cap = position.length / 3;
    position.push(((gap(1) + half(1)) / 2) * side, 0, 0.503);
    normal.push(0, 0, 1);
    uv.push(0, 0);
    steps.forEach((k) => {
      const [x, y] = rim(1, k);
      position.push(x * side, y, 0.5);
      normal.push(0, 0, 1);
      uv.push(0, 0);
    });
    for (let i = 0; i < around; i += 1) index.push(cap, cap + 1 + i, cap + 2 + i);
  });
  return { position, normal, uv, index };
}

interface Extra { shape?: Shape; top?: [number, number]; skin?: number; id?: number }
type Add = (a: number, b: number, z: number, w: number, d: number, tall: number, extra?: Extra) => void;

/** 옥상 — 난간, 기계실, 냉각기, 물탱크, 환기구 */
function roof(add: Add, rand: () => number, a: number, b: number, z: number, w: number, d: number, rich: boolean) {
  const bare = { skin: SKIN.bare };
  const wall = 0.14;
  if (rich) {
    [-1, 1].forEach((k) => {
      add(a, b + (k * (d - wall)) / 2, z, w, wall, 0.45, bare);
      add(a + (k * (w - wall)) / 2, b, z, wall, d, 0.45, bare);
    });
  }
  const side = rand() < 0.5 ? 1 : -1;
  add(a + side * w * 0.17, b, z, w * 0.36, d * 0.46, 0.9 + 0.7 * rand(), bare);
  if (!rich) return;
  const units = 2 + Math.floor(rand() * 3);
  for (let k = 0; k < units; k += 1) add(a - side * w * 0.26, b + d * (-0.3 + (0.6 * k) / Math.max(1, units - 1)), z, w * 0.2, d * 0.13, 0.45, bare);
  if (rand() < 0.4) add(a + side * w * 0.3, b + d * 0.32, z, 0.8, 0.8, 1.2, { shape: 'round', skin: SKIN.bare });
}

const spire = (add: Add, a: number, b: number, z: number, tall: number, w = 0.55) => {
  add(a, b, z, w, w, tall * 0.45, { top: [0.5, 0.5], skin: SKIN.bare });
  add(a, b, z + tall * 0.45, w * 0.45, w * 0.45, tall * 0.55, { top: [0.2, 0.2], skin: SKIN.lamp });
};

/** 큰길가의 높은 건물 — 종류마다 꼭대기의 모양이 다르다. w는 폭, tall은 몸통의 높이 */
const TOWERS: ((add: Add, rand: () => number, w: number, tall: number) => void)[] = [
  // 유리 판 두 장이 어긋나 선 건물
  (add, rand, w, tall) => {
    add(0, 0, 0, w, w, 2.2, { skin: SKIN.ribbon });
    add(-w * 0.14, -w * 0.17, 2.2, w * 0.6, w * 0.32, tall * 0.88);
    add(w * 0.1, w * 0.16, 2.2, w * 0.66, w * 0.32, tall);
    add(0, 0, 2.2, w * 0.3, w * 0.12, tall * 0.93, { skin: SKIN.bare });
    roof(add, rand, w * 0.1, w * 0.16, tall + 2.2, w * 0.66, w * 0.32, true);
    roof(add, rand, -w * 0.14, -w * 0.17, tall * 0.88 + 2.2, w * 0.6, w * 0.32, true);
  },
  // 둥근 건물 — 불 켜진 띠와 둥근 왕관
  (add, rand, w, tall) => {
    const round = { shape: 'round' as const };
    add(0, 0, 0, w, w, 1.8, { skin: SKIN.ribbon });
    add(0, 0, 1.8, w * 0.8, w * 0.8, tall * 0.7, round);
    add(0, 0, 1.8 + tall * 0.7, w * 0.84, w * 0.84, 0.5, { ...round, skin: SKIN.lamp });
    add(0, 0, 2.3 + tall * 0.7, w * 0.68, w * 0.68, tall * 0.24, round);
    add(0, 0, 2.3 + tall * 0.94, w * 0.72, w * 0.72, 0.4, { ...round, skin: SKIN.lamp });
    add(0, 0, 2.7 + tall * 0.94, w * 0.62, w * 0.62, 0.3, { ...round, skin: SKIN.stone });
    [[-0.13, -0.08], [0.13, 0.05], [-0.04, 0.17]].forEach(([x, y]) => add(x * w, y * w, 3 + tall * 0.94, w * 0.2, w * 0.15, 0.7, { skin: SKIN.bare }));
    if (rand() < 0.6) spire(add, 0, 0, 2.7 + tall, tall * 0.12);
  },
  // 위로 갈수록 가늘어지는 건물 — 비스듬히 잘린 꼭대기
  (add, rand, w, tall) => {
    add(0, 0, 0, w * 0.92, w * 0.92, tall * 0.86, { top: [0.66, 0.66] });
    add(0, 0, tall * 0.86, w * 0.61, w * 0.61, tall * 0.14, { top: [0.06, 0.92] });
    if (rand() < 0.5) spire(add, 0, 0, tall, tall * 0.1, 0.3);
  },
  // 헬기장이 있는 네모난 건물 — 중간에 물러난 기계층
  (add, rand, w, tall) => {
    const skin = rand() < 0.5 ? SKIN.ribbon : SKIN.stone;
    add(0, 0, 0, w, w, 1.8, { skin: SKIN.stone });
    add(0, 0, 1.8, w * 0.8, w * 0.7, tall * 0.5, { skin });
    add(0, 0, 1.8 + tall * 0.5, w * 0.72, w * 0.62, 0.9, { skin: SKIN.bare });
    add(0, 0, 2.7 + tall * 0.5, w * 0.8, w * 0.7, tall * 0.5, { skin });
    const z = 2.7 + tall;
    roof(add, rand, 0, 0, z, w * 0.8, w * 0.7, true);
    add(-w * 0.18, -w * 0.12, z, 0.3, 0.3, 1.4, { skin: SKIN.bare });
    add(-w * 0.18, -w * 0.12, z + 1.4, w * 0.4, w * 0.4, 0.18, { shape: 'round', skin: SKIN.deck });
  },
];

const cone = (add: Add, a: number, b: number, z: number, w: number, tall: number, roof_: number, id: number) => {
  add(a, b, z, w, w, tall, { shape: 'round', skin: SKIN.castle });
  add(a, b, z + tall, w * 1.25, w * 1.25, roof_, { shape: 'round', top: [0.02, 0.02], skin: SKIN.tile, id });
};

/** 송파구를 짓는다 — 석촌호수 위의 롯데월드타워를 가운데 두고 잠실의 아파트, 남쪽의 빌라, 강 건너와 강남 */
export function build(rand: () => number, small: boolean): Part[] {
  const list: Part[] = [];
  const c = Math.cos(TOWN.turn);
  const s = Math.sin(TOWN.turn);
  /** 거리에 맞춘 자리(동 a, 북 b)에 건물 하나를 앉힌다. 물이나 비탈이면 짓지 않는다 */
  const stand = (a: number, b: number, make: (add: Add) => void, shore = 4, fixed?: number) => {
    const { u, v } = fromTown(a, b);
    const g = groundAt(u, v);
    if (shoreAt(a, b) < shore || g.wet > 0.02 || g.height > 26) return;
    const id = fixed ?? rand();
    make((da, db, z, w, d, tall, extra = {}) => {
      // 맨 아래 덩어리는 땅속까지 내려 비탈에서도 뜨지 않게
      const deep = z === 0 ? 1.5 : 0;
      list.push({
        shape: extra.shape ?? 'box',
        at: [u + da * c - db * s, v + da * s + db * c, g.height + z - deep],
        size: [w, d, tall + deep],
        top: extra.top ?? [1, 1],
        skin: extra.skin ?? SKIN.glass,
        foot: z - deep,
        rand: extra.id ?? id,
      });
    });
  };
  const tree = (a: number, b: number, skin: number = SKIN.tree) => stand(a, b, (add) => {
    const w = 1.1 + 0.6 * rand();
    add(0, 0, 0.3, w, w, 0.9 + 0.7 * rand(), { shape: 'round', top: [0.45, 0.45], skin });
  }, 0.9);

  // ── 아파트 ──
  /** 옥상의 자잘한 설비까지 짓는 곳 — 가까이 보이는 잠실·송파동만. 강 건너와 남쪽 끝은 몸통만 세운다 */
  const close = (b: number) => !small && b > -72 && b < 205;
  /** 판상형 — 남쪽을 보는 긴 판. 뒤에는 계단실, 옥상에는 승강기 탑 */
  const slab = (a: number, b: number, w: number, tall: number, id?: number) => stand(a, b, (add) => {
    const d = 1.9;
    add(0, 0, 0, w, d, tall, { skin: SKIN.homes });
    const cores = Math.max(1, Math.round(w / 3.4));
    for (let k = 0; k < cores; k += 1) {
      const x = ((k + 0.5) / cores - 0.5) * w;
      add(x, d * 0.62, 0, 0.9, 0.6, tall + 0.7, { skin: SKIN.homes });
      add(x, 0.1, tall, 1.1, 1, 0.8, { skin: SKIN.bare });
    }
    if (close(b)) [-1, 1].forEach((k) => add(0, k * (d / 2 - 0.06), tall, w, 0.12, 0.35, { skin: SKIN.bare }));
  }, 4, id);
  /** 탑상형 — 십자로 겹친 몸통, 불 켜진 옥상 테 */
  const point = (a: number, b: number, tall: number, id: number) => stand(a, b, (add) => {
    add(0, 0, 0, 4.6, 2.3, tall, { skin: SKIN.homes });
    add(0, 0, 0, 2.3, 4.2, tall - 0.7, { skin: SKIN.homes });
    add(0, 0, tall, 2.6, 1.7, 1.1, { skin: SKIN.bare });
    if (rand() < 0.7) add(0, 0, tall + 1.1, 3, 2.1, 0.35, { skin: SKIN.lamp });
    if (close(b)) [-1, 1].forEach((k) => add(k * 1.7, 0, tall, 0.9, 1.3, 0.5, { skin: SKIN.bare }));
  }, 4, id);
  const garden = (a: number, b: number, count: number, wide = 9) => {
    for (let k = 0; k < (count * (small ? 0.45 : 0.75)); k += 1) tree(a + (rand() - 0.5) * wide, b + (rand() - 0.5) * wide, rand() < 0.22 ? SKIN.blossom : SKIN.tree);
  };

  // ── 거리의 건물 ──
  const middle = (a: number, b: number, w: number, d: number, tall: number) => stand(a, b, (add) => {
    if (rand() < 0.45) {
      add(0, -d * 0.2, 0, w, d * 0.6, tall, { skin: SKIN.stone });
      add(-w * 0.28, d * 0.2, 0, w * 0.44, d * 0.6, tall * 0.7, { skin: SKIN.stone });
      roof(add, rand, 0, -d * 0.2, tall, w, d * 0.6, close(b));
    } else {
      add(0, 0, 0, w, d, tall * 0.3, { skin: SKIN.stone });
      add(0, 0, tall * 0.3, w * 0.8, d * 0.8, tall * 0.7, { skin: rand() < 0.5 ? SKIN.ribbon : SKIN.glass });
      roof(add, rand, 0, 0, tall, w * 0.8, d * 0.8, close(b));
    }
  });
  /** 빌라 — 붉은 벽돌 3~5층, 초록 방수 옥상, 옥탑과 물탱크 */
  const villa = (a: number, b: number) => stand(a, b, (add) => {
    const w = 2 + 0.7 * rand();
    const d = 2 + 0.6 * rand();
    const h = 1.8 + 1.4 * rand();
    add(0, 0, 0, w, d, h, { skin: SKIN.villa });
    const side = rand() < 0.5 ? 1 : -1;
    if (Math.abs(b) < 72) add(side * w * 0.24, d * 0.2, h, w * 0.42, d * 0.45, 0.75, { skin: SKIN.villa });
    if (close(b) && rand() < 0.6) add(-side * w * 0.26, -d * 0.24, h, 0.5, 0.5, 0.55, { shape: 'round', skin: SKIN.bare });
  }, 2.5);
  const offices = (a: number, b: number, tall: number) => {
    stand(a, b, (add) => TOWERS[kind % TOWERS.length](add, rand, 7.4 + 1.4 * rand(), tall));
    // 이웃한 건물이 같은 모양이 되지 않게 차례를 건너뛴다
    kind += 1 + Math.floor(rand() * 2);
  };
  let kind = 0;

  // ── 롯데월드타워와 롯데월드몰 ──
  const { a: ta, b: tb, w: wide, tall: peak } = LOTTE;
  stand(ta, tb, (add) => {
    add(0, 0, 0, wide * 1.5, wide * 1.42, 2.4, { skin: SKIN.ribbon });
    add(0, 0, 2.4, wide * 1.12, wide * 1.12, 1, { top: [0.9, 0.9], skin: SKIN.vault });
    add(0, 0, 0, wide, wide, peak, { shape: 'loft', skin: SKIN.silver });
    // 갈라진 꼭대기를 잇는 하늘다리
    add(0, 0, peak * 0.935, wide * 0.24, 0.5, 0.45, { skin: SKIN.lamp });
    [-1, 1].forEach((k) => add(k * wide * 0.15, 0, peak, 0.22, 0.22, 2.2, { top: [0.3, 0.3], skin: SKIN.lamp }));
    // 몰 — 물결치듯 이어진 낮은 건물, 유리 지붕
    add(18.5, 1.5, 0, 14.5, 18, 5.2, { skin: SKIN.stone });
    add(18.5, 1.5, 5.2, 12.6, 15.6, 1.4, { skin: SKIN.ribbon });
    add(18.5, 1.5, 6.6, 3, 14, 0.8, { top: [0.3, 0.96], skin: SKIN.vault });
    [-1, 1].forEach((k) => add(18.5 + k * 4.2, 1.5 + k * 3.4, 6.6, 3.4, 4.6, 0.9, { skin: SKIN.bare }));
    add(18.5, -7.4, 5.2, 9, 2.6, 0.9, { skin: SKIN.vault });
  }, 1, 0.55);

  // ── 롯데월드 — 유리 지붕 아래의 놀이공원, 계단처럼 물러난 호텔, 백화점 ──
  stand(-26, 87, (add) => {
    add(0, 0, 0, 30, 18, 4.6, { skin: SKIN.stone });
    add(-2, 0, 4.6, 20, 13, 2.6, { top: [0.82, 0.5], skin: SKIN.vault });
    add(12, 2, 4.6, 5.4, 11, 3, { skin: SKIN.ribbon });
    roof(add, rand, 12, 2, 7.6, 5.4, 11, true);
    add(9.5, 14, 0, 13, 5, 12, { skin: SKIN.piers });
    add(9.5, 14, 12, 10, 4.4, 5, { skin: SKIN.piers });
    add(9.5, 14, 17, 6.6, 3.6, 3.4, { skin: SKIN.piers });
    add(9.5, 14, 20.4, 5, 2.4, 0.6, { skin: SKIN.lamp });
    add(-9, 14, 0, 14, 6, 6.4, { skin: SKIN.stone });
    roof(add, rand, -9, 14, 6.4, 14, 6, true);
  }, 1, 0.22);

  // ── 매직아일랜드 — 성과 자이로드롭 ──
  const { a: ia, b: ib } = ISLAND;
  stand(ia, ib, (add) => {
    const blue = 0.93;
    add(0, 0, 0, 5, 3, 2.6, { skin: SKIN.castle });
    [[-2.5, -1.5], [2.5, -1.5], [-2.5, 1.5], [2.5, 1.5]].forEach(([x, y]) => cone(add, x, y, 0, 1.05, 3.4, 1.9, blue));
    cone(add, 0, 0.2, 2.6, 1.7, 2.6, 3, blue);
    [[-1.2, -0.7, 2], [1.2, -0.7, 2.4], [0.9, 1, 3.2], [-0.9, 1, 1.4]].forEach(([x, y, h]) => cone(add, x, y, 2.6, 0.66, h, 1.5, blue));
    // 자이로드롭 — 높은 기둥과 둥근 자리
    add(-7, -1, 0, 0.55, 0.55, 11, { shape: 'round', skin: SKIN.bare });
    add(-7, -1, 6.6, 2.4, 2.4, 0.5, { shape: 'round', skin: SKIN.lamp });
    add(-7, -1, 11, 1.2, 1.2, 0.6, { shape: 'round', skin: SKIN.lamp });
    // 회전목마와 천막들
    [[6.4, 0.4, 2.6], [5.2, -3.4, 1.6], [-3.8, 4, 1.7], [3, 4.2, 1.5]].forEach(([x, y, w], k) => {
      add(x, y, 0, w * 0.86, w * 0.86, 1, { shape: 'round', skin: SKIN.vault });
      add(x, y, 1, w, w, w * 0.42, { shape: 'round', top: [0.04, 0.04], skin: SKIN.tile, id: k * 0.21 });
    });
    // 롤러코스터 — 기둥 위로 오르내리는 길
    const at = (k: number) => [6.2 * Math.sin(k) - 1, 3.6 * Math.cos(k) - 0.4, 2 + 1.5 * Math.sin(k * 3)];
    for (let k = 0; k < (small ? 16 : 34); k += 1) {
      const [x, y, z] = at((k / (small ? 16 : 34)) * Math.PI * 2);
      add(x, y, z, 0.62, 0.62, 0.16, { shape: 'round', skin: SKIN.lamp });
      if (k % 2) add(x, y, 0.1, 0.12, 0.12, z, { skin: SKIN.bare });
    }
  }, 1, 0.12);
  // 섬으로 건너가는 다리
  list.push({ shape: 'box', at: [...at2(ISLAND.a, 65), 0.7], size: [1.3, 9, 0.35], top: [1, 1], skin: SKIN.deck, foot: 0.7, rand: BRIDGE });

  // 석촌호수를 두른 벚나무 — 산책길 두 줄
  for (let a = -68; a <= 80; a += small ? 1.9 : 1.05) {
    for (let b = 34; b <= 76; b += small ? 1.9 : 1.05) {
      const d = shoreAt(a, b);
      if (d > 1 && d < 5.2 && rand() < 0.62 && Math.hypot(a - ia, b - ib) > 13) tree(a + 0.5 * rand(), b + 0.5 * rand(), SKIN.blossom);
    }
  }

  // ── 잠실종합운동장 — 올림픽주경기장, 야구장, 체육관 ──
  stand(-104, 134, (add) => {
    add(0, 0, 0, 27, 23, 3.4, { shape: 'round', top: [1.12, 1.12], skin: SKIN.bowl });
    add(23, 11, 0, 14, 14, 2.6, { shape: 'round', top: [1.1, 1.1], skin: SKIN.bowl });
    [0.4, 1.4, 2.4, 3.6, 4.6, 5.7].forEach((k) => {
      add(23 + 8.6 * Math.cos(k), 11 + 8.6 * Math.sin(k), 0, 0.24, 0.24, 6, { skin: SKIN.cable });
      add(23 + 8.6 * Math.cos(k), 11 + 8.6 * Math.sin(k), 6, 1.5, 0.3, 0.8, { skin: SKIN.lamp });
    });
    add(23, -9, 0, 9, 9, 2.2, { shape: 'round', skin: SKIN.castle });
    add(23, -9, 2.2, 9.6, 9.6, 1.2, { shape: 'round', top: [0.3, 0.3], skin: SKIN.bare });
  }, 1, 0.42);
  garden(-104, 113, 60, 34);

  // ── 올림픽공원 — 세계평화의문과 풀밭 언덕의 나무 ──
  stand(PARK.a - 25, PARK.b + 2, (add) => {
    [-1, 1].forEach((k) => {
      add(0, k * 2.6, 0, 1.1, 0.9, 4, { skin: SKIN.castle });
      add(0, k * 3.4, 4, 3, 5.6, 0.7, { skin: SKIN.tile, top: [1.2, 1.1], id: 0.2 });
    });
  }, 1, 0.3);
  for (let k = 0; k < (small ? 130 : 380); k += 1) {
    const f = rand() * Math.PI * 2;
    const r = PARK.r * Math.sqrt(rand());
    const a = PARK.a + r * Math.cos(f);
    const b = PARK.b + r * Math.sin(f);
    if (Math.sin(a * 0.19) + Math.sin(b * 0.23 + 1) > -0.5) tree(a, b, rand() < 0.15 ? SKIN.blossom : SKIN.tree);
  }

  const n = 15;
  for (let i = -n; i <= n; i += 1) {
    for (let j = -10; j <= 27; j += 1) {
      const a = i * TOWN.block;
      const b = j * TOWN.block;
      const near = town(a, b);
      const luck = rand();
      const taken = (b > 66 && b < 106 && a > -50 && a < 44) || (a > -128 && a < -68 && b > 103 && b < 156) || Math.hypot(a - PARK.a, b - PARK.b) < PARK.r + 5;
      if (near <= 0.05 || taken) continue;
      const block = Math.floor((a + 600) / 36) * 7 + Math.floor((b + 600) / 36);
      const same = (block * 0.618) % 1;
      // 호수를 가리지 않게 물가에는 높은 건물을 두지 않는다
      const lakeside = b < 100 && shoreAt(a, b) < 15;
      if (shoreAt(a, b) < 5) {
        // 강가의 풀밭과 산책길
        if (shoreAt(a, b) > -4) garden(a, b, 9);
      } else if (a < -142 && b < 165) {
        // 탄천 건너 강남 — 삼성동의 높은 사무실
        if (luck < 0.7) offices(a, b, 13 + 20 * rand() ** 1.6);
        else for (let k = 0; k < 4; k += 1) middle(a + (k % 2 ? 2.45 : -2.45), b + (k > 1 ? 2.45 : -2.45), 4.1, 4.1, 4 + 7 * rand());
      } else if (b > 200) {
        // 강 건너 광진구
        if (luck < 0.1) offices(a, b, 14 + 14 * rand());
        else if (luck < 0.42) [-3, 1.6].forEach((k) => slab(a, b + k, 9, 6 + 5 * same));
        else for (let k = 0; k < 9; k += 1) if (rand() < (small ? 0.5 : 0.92)) villa(a + ((k % 3) - 1) * 3.1, b + (Math.floor(k / 3) - 1) * 3.1);
      } else if ((i === 0 || i === 1) && b < 30) {
        // 송파대로 양옆
        if (luck < 0.62 && !lakeside) offices(a, b, 9 + 9 * rand());
        else for (let k = 0; k < 4; k += 1) middle(a + (k % 2 ? 2.45 : -2.45), b + (k > 1 ? 2.45 : -2.45), 4.1, 4.1, 4 + 6 * rand());
      } else if (b > 104 && a > 8 && a < 66) {
        // 잠실주공5단지 — 15층짜리 긴 판이 나란히
        [-3.2, 2.6].forEach((k) => slab(a, b + k, 10.4, 6.6, 0.08));
        garden(a, b, 7);
      } else if (b > 104 || (a < -50 && b > 30) || (b < -52 && Math.abs(a) < 62)) {
        // 엘스·리센츠·트리지움, 파크리오, 레이크팰리스, 남쪽의 헬리오시티
        const tall = 12.5 + 5 * same;
        if ((i + j) % 2) {
          point(a - 2.6, b + 2.2, tall + 1.5 * rand(), same);
          if (luck < 0.8) point(a + 3, b - 2.6, tall - 2 * rand(), same);
        } else [-2.9, 2.6].forEach((k) => slab(a, b + k, 9.4, tall - 3 * rand(), same));
        garden(a, b, 8);
      } else if (b > 30) {
        // 방이동·송파동의 거리
        if (luck < 0.3 && !lakeside) offices(a, b, 8 + 7 * rand());
        else for (let k = 0; k < 4; k += 1) middle(a + (k % 2 ? 2.45 : -2.45), b + (k > 1 ? 2.45 : -2.45), 4.1, 4.1, 3.5 + 5.5 * rand());
      } else if (luck < 0.16) {
        for (let k = 0; k < 2; k += 1) middle(a, b + (k ? 2.5 : -2.5), 8.4, 4.2, 4 + 5 * rand());
      } else if (luck < 0.2) garden(a, b, 14);
      else for (let k = 0; k < 9; k += 1) if (rand() < (small ? 0.55 : 0.94)) villa(a + ((k % 3) - 1) * 3.1 + 0.2 * (rand() - 0.5), b + (Math.floor(k / 3) - 1) * 3.1);
    }
  }
  return [...list, ...bridges()];
}

function at2(a: number, b: number): [number, number] {
  const { u, v } = fromTown(a, b);
  return [u, v];
}

/** 한강의 다리 — 청담대교, 잠실대교(송파대로), 잠실철교(전철이 다닌다), 올림픽대교(가운데 주탑에서 줄을 늘어뜨린다) */
function bridges(): Part[] {
  const list: Part[] = [];
  [[-78, 1], [6, 1.5], [54, 0.7], [86, 1.4]].forEach(([a, wide], k) => {
    const mid = han(a);
    const long = HAN * 2 + 9;
    const add = (da: number, db: number, z: number, w: number, d: number, tall: number, skin: number, top: [number, number] = [1, 1]) => list.push({
      shape: 'box', at: [...at2(a + da, mid + db), z], size: [w, d, tall], top, skin, foot: z, rand: BRIDGE,
    });
    add(0, 0, 2, 1.8 * wide, long, 0.4, SKIN.deck);
    for (let p = -3; p <= 3; p += 1) if (k < 3 || p) add(0, p * 7, 0, 1.4 * wide, 0.7, 2, SKIN.bare);
    if (k === 2) {
      // 철교의 난간 틀
      [-1, 1].forEach((e) => add(e * 0.62, 0, 2.4, 0.08, long * 0.86, 1.3, SKIN.cable));
    }
    if (k === 3) {
      // 네 다리가 하나로 모이는 주탑과 성화
      [-1, 1].forEach((e) => {
        add(e * 0.95, 0, 2.4, 0.07, 46, 15, SKIN.cable, [1, 0.02]);
        [-1, 1].forEach((f) => add(e * 0.8, f * 0.8, 0, 0.7, 0.7, 17, SKIN.castle));
      });
      add(0, 0, 16.8, 2.3, 2.3, 3, SKIN.castle, [0.4, 0.4]);
      add(0, 0, 19.8, 0.9, 0.9, 1.6, SKIN.lamp, [0.3, 0.3]);
    }
  });
  return list;
}
