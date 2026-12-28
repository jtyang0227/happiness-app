/** 두 서울의 건물 — 한 채를 여러 덩어리(몸통·물러난 층·옥상 설비·첨탑)로 짓는다. three.js 없이 돌아가는 부분만(단위 테스트 대상) */
import { BLOCK, LOTTE, NAMSAN, REACH, RIVER, TURNS, ceiling, fromTown, knoll, landAt, namsan, noise, river, shoreAt } from './city';

/** 덩어리의 겉 — `cityShaders.ts`가 같은 숫자로 칠한다 */
export const SKIN = {
  glass: 0, stone: 1, ribbon: 2, piers: 3, homes: 4, bare: 5, lamp: 6, deck: 7, tree: 8, silver: 9, villa: 10, mast: 11, far: 12, cable: 13,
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
  /** 돌아선 각(0 이상 π 미만) */
  turn: number;
  /** 건물 바닥에서 이 덩어리까지의 높이 — 층의 줄이 이어지게 */
  foot: number;
  /** 한 건물은 같은 값 */
  rand: number;
}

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
  // 계단처럼 물러나는 건물 — 층마다 테두리에 불이 켜지고 끝에 첨탑이 선다
  (add, rand, w, tall) => {
    let z = 0;
    [[1, 0.34], [0.8, 0.28], [0.6, 0.22], [0.4, 0.16]].forEach(([wide, part], k) => {
      const h = tall * part;
      add(0, 0, z, w * wide, w * wide * 0.92, h, { skin: SKIN.piers });
      if (k) add(0, 0, z + h - 0.35, w * wide * 1.02, w * wide * 0.94, 0.4, { skin: SKIN.lamp });
      z += h;
    });
    spire(add, 0, 0, z, tall * (0.12 + 0.1 * rand()), 0.7);
  },
  // 하늘다리로 이어진 두 채
  (add, rand, w, tall) => {
    add(0, 0, 0, w * 1.05, w * 0.8, 2.6, { skin: SKIN.stone });
    [-1, 1].forEach((k) => {
      const h = tall * (k > 0 ? 1 : 0.9);
      add(k * w * 0.3, 0, 2.6, w * 0.36, w * 0.6, h);
      add(k * w * 0.3, 0, 2.6 + h, w * 0.36, w * 0.6, tall * 0.05, { top: [0.9, 0.55], skin: SKIN.bare });
      roof(add, rand, k * w * 0.3, 0, 2.6 + h, w * 0.3, w * 0.3, false);
    });
    add(0, 0, 2.6 + tall * 0.58, w * 0.3, w * 0.22, 1.4, { skin: SKIN.lamp });
  },
  // 얇은 판 — 옆면을 따라 한 줄의 빛
  (add, rand, w, tall) => {
    add(0, 0, 0, w, w * 0.62, 2.4, { skin: SKIN.ribbon });
    add(0, 0, 2.4, w * 0.92, w * 0.36, tall, { skin: SKIN.piers });
    [-1, 1].forEach((k) => add(k * w * 0.47, 0, 2.4, 0.12, w * 0.06, tall * 1.03, { skin: SKIN.lamp }));
    add(0, 0, 2.4 + tall, w * 0.7, w * 0.26, 1.6, { skin: SKIN.bare });
    if (rand() < 0.5) spire(add, w * 0.2, 0, 4 + tall, tall * 0.14, 0.4);
  },
];

export interface City {
  /** 두 서울에 똑같이 서는 건물 */
  both: Part[];
  /** 아래에서는 관람객의 언덕이 차지한 자리 — 머리 위 서울에만 서는 건물 */
  above: Part[];
  /** 관람객이 선 언덕의 나무 — 아래 서울에만 */
  below: Part[];
}

/**
 * 도시를 짓는다 — 가까운 곳은 옥상 설비까지, 멀어질수록 덩어리만. 관람객 쪽에서 가까운 순서로 돌려준다(가려진 곳을 다시 칠하지 않게).
 */
export function build(rand: () => number, small: boolean): City {
  const both: Part[] = [];
  const above: Part[] = [];
  const below: Part[] = [];
  let list = both;
  /** (u, v)에 건물 하나를 앉힌다. 비탈에서도 뜨지 않게 맨 아래 덩어리는 땅속까지 내린다 */
  const stand = (u: number, v: number, turn: number, make: (add: Add) => void, fixed?: number) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const base = landAt(u, v, list === below);
    const id = fixed ?? rand();
    const into = list;
    make((da, db, z, w, d, tall, extra = {}) => {
      const deep = z === 0 ? 1.5 : 0;
      into.push({
        shape: extra.shape ?? 'box',
        at: [u + da * c - db * s, v + da * s + db * c, base + z - deep],
        size: [w, d, tall + deep],
        top: extra.top ?? [1, 1],
        skin: extra.skin ?? SKIN.glass,
        turn: ((turn % Math.PI) + Math.PI) % Math.PI,
        foot: z - deep,
        rand: extra.id ?? id,
      });
    });
  };
  const RICH = small ? 105 : 190;
  const PLAIN = small ? 270 : 430;

  for (let side = 0; side < 2; side += 1) {
    const turn = TURNS[side];
    const n = Math.ceil(REACH / BLOCK) + 4;
    let kind = side * 3;
    for (let i = -n; i <= n; i += 1) {
      for (let j = -n; j <= n; j += 1) {
        const { u, v } = fromTown(i * BLOCK, j * BLOCK, side);
        const d = Math.hypot(u, v);
        if (d > REACH - 40 || (side === 0) !== (v < river(u)) || shoreAt(u, v) < 7) continue;
        if (landAt(u, v, false) > 8 || Math.hypot(u - LOTTE.u, v - LOTTE.v) < 27) continue;
        const hill = knoll(u, v);
        // 언덕 자락의 어중간한 자리는 비워 둔다
        if (hill > 2.5 && hill < 5) continue;
        list = hill >= 5 ? above : both;
        const luck = rand();
        const high = ceiling(u, v) * (0.62 + 0.5 * rand());
        const at = (da: number, db: number) => fromTown(i * BLOCK + da, j * BLOCK + db, side);
        const lots = (count: number, make: (x: number, y: number) => void) => {
          for (let k = 0; k < count; k += 1) make(k % 2 ? 2.5 : -2.5, k > 1 ? 2.5 : -2.5);
        };

        if (d > PLAIN) {
          // 멀리 있는 도시 — 네 블록을 한 묶음으로, 큰 덩어리 몇 개
          if ((i + j * 3) % (small ? 5 : 3)) continue;
          const count = d > 680 ? 2 : 3;
          for (let k = 0; k < count; k += 1) {
            const p = at((rand() - 0.5) * 30, (rand() - 0.5) * 22);
            if (shoreAt(p.u, p.v) < 6 || landAt(p.u, p.v, false) > 7) continue;
            const tall = high * (0.55 + 0.6 * rand());
            stand(p.u, p.v, turn, (add) => {
              const w = 6 + 5 * rand();
              add(0, 0, 0, w, 5 + 4 * rand(), tall, { skin: SKIN.far });
              if (rand() < 0.4) add(0, 0, tall, w * 0.5, 3, 2 + 3 * rand(), { skin: SKIN.far });
            });
          }
          continue;
        }

        const rich = d < RICH;
        if (high > 21 && luck < 0.86) {
          stand(u, v, turn, (add) => TOWERS[kind % TOWERS.length](add, rand, 7.6 + 1.6 * rand(), high));
          kind += 1 + Math.floor(rand() * 2);
        } else if (luck < (side ? 0.5 : 0.16)) {
          // 아파트 단지 — 나란한 판
          const same = noise(i / 3 + 40, j / 3);
          const tall = 9 + 7 * same;
          [-2.9, 2.7].forEach((y) => {
            const p = at(0, y);
            stand(p.u, p.v, turn, (add) => {
              const w = 9.6;
              add(0, 0, 0, w, 1.9, tall, { skin: SKIN.homes });
              if (!rich) return;
              [-0.25, 0.25].forEach((x) => {
                add(x * w, 1.2, 0, 0.9, 0.6, tall + 0.7, { skin: SKIN.homes });
                add(x * w, 0.1, tall, 1.1, 1, 0.8, { skin: SKIN.bare });
              });
            }, same);
          });
        } else if (luck < 0.62) {
          // 거리의 건물 — 한 블록에 넷
          lots(4, (x, y) => {
            const p = at(x, y);
            const tall = Math.min(high, 5 + 9 * rand() ** 1.5);
            stand(p.u, p.v, turn, (add) => {
              const w = 3.6 + 0.8 * rand();
              const deep = 3.6 + 0.8 * rand();
              if (!rich || rand() < 0.4) add(0, 0, 0, w, deep, tall, { skin: rand() < 0.6 ? SKIN.stone : SKIN.ribbon });
              else {
                add(0, 0, 0, w, deep, tall * 0.32, { skin: SKIN.stone });
                add(0, 0, tall * 0.32, w * 0.82, deep * 0.82, tall * 0.68, { skin: rand() < 0.5 ? SKIN.ribbon : SKIN.glass });
              }
              if (rich) roof(add, rand, 0, 0, tall, w * 0.8, deep * 0.8, true);
              else if (rand() < 0.5) add(w * 0.15, 0, tall, w * 0.4, deep * 0.4, 0.9, { skin: SKIN.bare });
            });
          });
        } else {
          // 낮은 집들 — 붉은 벽돌과 초록 옥상
          for (let k = 0; k < 9; k += 1) {
            if (rand() > (small ? 0.5 : 0.9)) continue;
            const p = at(((k % 3) - 1) * 3.2, (Math.floor(k / 3) - 1) * 3.2);
            stand(p.u, p.v, turn, (add) => {
              const w = 2.1 + 0.7 * rand();
              const deep = 2.1 + 0.7 * rand();
              const tall = 1.9 + 2.2 * rand();
              add(0, 0, 0, w, deep, tall, { skin: SKIN.villa });
              if (rich) add((rand() < 0.5 ? 1 : -1) * w * 0.24, deep * 0.2, tall, w * 0.42, deep * 0.45, 0.75, { skin: SKIN.villa });
            });
          }
        }
      }
    }
  }

  list = both;
  // ── 남산과 그 위의 탑 — 돌로 된 몸통, 세 층의 전망대, 붉고 흰 안테나 ──
  const round = { shape: 'round' as const };
  stand(NAMSAN.u, NAMSAN.v, 0, (add) => {
    const plain = { ...round, skin: SKIN.mast, id: 0.2 };
    const banded = { ...round, skin: SKIN.mast, id: 0.8 };
    add(0, 0, 0, 13, 13, 1.6, { ...round, skin: SKIN.bare });
    add(0, 0, 1.6, 10, 10, 1.8, { ...round, skin: SKIN.ribbon });
    add(0, 0, 3.4, 11, 11, 0.4, { ...round, skin: SKIN.bare });
    add(0, 0, 3.8, 3.3, 3.3, 15.4, { ...plain, top: [0.78, 0.78] });
    add(0, 0, 19.2, 3, 3, 1.3, { ...plain, top: [2.35, 2.35] });
    add(0, 0, 20.5, 7.3, 7.3, 1.3, { ...round, skin: SKIN.ribbon });
    add(0, 0, 21.8, 7.7, 7.7, 0.3, { ...round, skin: SKIN.lamp });
    add(0, 0, 22.1, 7, 7, 1.3, { ...round, skin: SKIN.ribbon });
    add(0, 0, 23.4, 7.5, 7.5, 0.3, { ...round, skin: SKIN.lamp });
    add(0, 0, 23.7, 5.4, 5.4, 1.2, { ...round, skin: SKIN.ribbon });
    add(0, 0, 24.9, 5.7, 5.7, 0.35, { ...round, skin: SKIN.bare });
    add(0, 0, 25.2, 2.2, 2.2, 2, plain);
    add(0, 0, 27.2, 1.5, 1.5, 7.4, { ...banded, top: [0.62, 0.62] });
    add(0, 0, 34.6, 1.3, 1.3, 0.25, { ...round, skin: SKIN.bare });
    add(0, 0, 34.8, 0.75, 0.75, 5, { ...banded, top: [0.5, 0.5] });
    add(0, 0, 39.8, 0.26, 0.26, NAMSAN.tower - 39.8, { ...round, skin: SKIN.lamp });
  }, 0.2);
  // 산자락의 집과 산마루의 나무
  for (let k = 0; k < (small ? 420 : 1100); k += 1) {
    const f = rand() * Math.PI * 2;
    const r = NAMSAN.r * (0.1 + 0.94 * Math.sqrt(rand()));
    const u = NAMSAN.u + r * Math.cos(f);
    const v = NAMSAN.v + r * Math.sin(f);
    if (namsan(u, v) < 3) continue;
    const w = 2.2 + 2.2 * rand();
    stand(u, v, rand() * 3, (add) => add(0, 0, 0, w, w, 1.6 + 1.5 * rand(), { top: [0.4, 0.4], skin: SKIN.tree }));
  }

  // 한옥 사이와 뒷산의 나무 — 관람객의 집 둘레는 비운다
  list = below;
  for (let k = 0; k < (small ? 380 : 1000); k += 1) {
    const u = (rand() - 0.5) * 330;
    const v = 62 - 300 * rand() ** 1.15;
    if (knoll(u, v) < 6 || (Math.abs(u) < 19 && v < 14 && v > -26)) continue;
    const w = 1.6 + 2.4 * rand();
    stand(u, v, rand() * 3, (add) => {
      add(0, 0, 0, w, w, 1.5 + 1.2 * rand(), { top: [0.7, 0.7], skin: SKIN.tree });
      add(0, 0, 1.6, w * 0.8, w * 0.8, 1 + rand(), { top: [0.3, 0.3], skin: SKIN.tree });
    });
  }
  list = both;

  // ── 롯데월드타워 ──
  stand(LOTTE.u, LOTTE.v, 0.5, (add) => {
    const { w, tall } = LOTTE;
    add(0, 0, 0, w * 1.5, w * 1.42, 2.4, { skin: SKIN.ribbon });
    add(0, 0, 0, w, w, tall, { shape: 'loft', skin: SKIN.silver });
    // 갈라진 꼭대기를 잇는 하늘다리
    add(0, 0, tall * 0.935, w * 0.24, 0.5, 0.45, { skin: SKIN.lamp });
    [-1, 1].forEach((k) => add(k * w * 0.15, 0, tall, 0.22, 0.22, 2.4, { top: [0.3, 0.3], skin: SKIN.lamp }));
    add(21, 2, 0, 16, 20, 5.4, { skin: SKIN.stone });
    add(21, 2, 5.4, 13.6, 17, 1.5, { skin: SKIN.ribbon });
  }, 0.55);

  // ── 강의 다리 ──
  [-300, -214, -132, -58, 22, 104, 188, 286].forEach((u, k) => {
    const mid = river(u);
    const long = RIVER * 2 + 9;
    const add = (da: number, db: number, z: number, w: number, d: number, tall: number, skin: number, top: [number, number] = [1, 1]) => both.push({
      shape: 'box', at: [u + da, mid + db, z], size: [w, d, tall], top, skin, turn: 0, foot: z, rand: BRIDGE,
    });
    add(0, 0, 2.2, 2.6, long, 0.45, SKIN.deck);
    for (let p = -3; p <= 3; p += 1) add(0, p * 8, 0, 2, 0.8, 2.2, SKIN.bare);
    // 세 다리 가운데 하나는 줄로 매단 다리
    if (k % 3 === 1) {
      [-12, 12].forEach((b) => {
        [-1, 1].forEach((e) => add(e * 1.35, b, 0, 0.5, 0.7, 13, SKIN.lamp));
        add(0, b, 2.6, 0.12, 22, 9.8, SKIN.cable, [1, 0.03]);
      });
    }
  });

  const near = (p: Part) => p.at[0] ** 2 + p.at[1] ** 2;
  both.sort((p, q) => near(p) - near(q));
  above.sort((p, q) => near(p) - near(q));
  return { both, above, below };
}
