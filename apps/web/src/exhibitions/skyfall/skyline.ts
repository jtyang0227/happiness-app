/** 머리 위 도시의 건물 — 한 채를 여러 덩어리(몸통·물러난 층·옥상 설비·첨탑)로 짓는다. three.js 없이 돌아가는 부분만(단위 테스트 대상). 길이는 m */
import { TOWN, groundAt, river, town } from './overhead';

/** 덩어리의 겉 — `overheadShaders.ts`가 같은 숫자로 칠한다 */
export const SKIN = { glass: 0, stone: 1, ribbon: 2, piers: 3, homes: 4, bare: 5, lamp: 6, tile: 7, deck: 8, cable: 9, tree: 10 } as const;
export type Shape = 'box' | 'round' | 'twist';

export interface Part {
  shape: Shape;
  /** 가운데 자리와 바닥 높이 */
  at: [u: number, v: number, base: number];
  /** 폭·깊이·높이 */
  size: [w: number, d: number, tall: number];
  /** 윗면이 아랫면의 몇 배인가. twist는 [배, 비튼 각] */
  top: [number, number];
  skin: number;
  /** 건물 바닥에서 이 덩어리까지의 높이 — 층의 줄이 이어지게 */
  foot: number;
  /** 한 건물은 같은 값 */
  rand: number;
}

interface Extra { shape?: Shape; top?: [number, number]; skin?: number }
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

/** 높은 건물 — 종류마다 꼭대기의 모양이 다르다. w는 폭, tall은 몸통의 높이 */
const TOWERS: ((add: Add, rand: () => number, w: number, tall: number) => void)[] = [
  // 계단처럼 물러나는 옛 고층 건물 — 모서리를 파낸 십자 몸통, 첨탑
  (add, rand, w, tall) => {
    const skin = SKIN.piers;
    add(0, 0, 0, w, w, tall * 0.22, { skin });
    let z = tall * 0.22;
    [[0.84, 0.36], [0.64, 0.26], [0.44, 0.16]].forEach(([k, h]) => {
      add(0, 0, z, w * k, w * k * 0.72, tall * h, { skin });
      add(0, 0, z, w * k * 0.72, w * k, tall * h * 0.97, { skin });
      z += tall * h;
    });
    add(0, 0, z, w * 0.3, w * 0.3, tall * 0.07, { top: [0.35, 0.35], skin: SKIN.lamp });
    spire(add, 0, 0, z + tall * 0.07, tall * (0.14 + 0.08 * rand()), w * 0.09);
  },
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
    add(0, 0, 2.7 + tall * 0.94, w * 0.5, w * 0.5, tall * 0.06, { ...round, top: [0.6, 0.6], skin: SKIN.bare });
    if (rand() < 0.6) spire(add, 0, 0, 2.7 + tall, tall * 0.12);
  },
  // 비틀린 건물
  (add, rand, w, tall) => {
    add(0, 0, 0, w, w, 1.6, { skin: SKIN.ribbon });
    add(0, 0, 1.6, w * 0.72, w * 0.72, tall, { shape: 'twist', top: [0.8, 1.1 + 0.6 * rand()] });
    add(0, 0, 1.6 + tall, w * 0.2, w * 0.2, 1.4, { shape: 'round', skin: SKIN.bare });
  },
  // 묶음 기둥 — 아홉 칸이 저마다 다른 높이에서 끝난다
  (add, rand, w, tall) => {
    const k = w * 0.31;
    [0.52, 0.8, 0.6, 0.86, 1, 0.92, 0.66, 0.78, 0.45].forEach((h, i) => {
      add(((i % 3) - 1) * k, (Math.floor(i / 3) - 1) * k, 0, k, k, tall * h, { skin: SKIN.ribbon });
      if (i !== 4) add(((i % 3) - 1) * k, (Math.floor(i / 3) - 1) * k, tall * h, k * 0.5, k * 0.5, 0.5, { skin: SKIN.bare });
    });
    [-1, 1].forEach((s) => spire(add, s * k * 0.25, 0, tall, tall * (0.2 + 0.04 * rand()), 0.36));
  },
  // 위로 갈수록 가늘어지는 건물 — 비스듬히 잘린 꼭대기
  (add, rand, w, tall) => {
    add(0, 0, 0, w * 0.92, w * 0.92, tall * 0.86, { top: [0.66, 0.66] });
    add(0, 0, tall * 0.86, w * 0.61, w * 0.61, tall * 0.14, { top: [0.06, 0.92] });
    if (rand() < 0.5) spire(add, 0, 0, tall, tall * 0.1, 0.3);
  },
  // 쌍둥이 — 가운데를 잇는 다리
  (add, rand, w, tall) => {
    add(0, 0, 0, w, w * 0.9, 2, { skin: SKIN.stone });
    [-1, 1].forEach((s) => {
      add(s * w * 0.29, 0, 2, w * 0.36, w * 0.5, tall * 0.8, { skin: SKIN.piers });
      add(s * w * 0.29, 0, 2 + tall * 0.8, w * 0.28, w * 0.38, tall * 0.12, { skin: SKIN.piers });
      add(s * w * 0.29, 0, 2 + tall * 0.92, w * 0.28, w * 0.38, tall * 0.08, { top: [0.1, 0.1], skin: SKIN.lamp });
      spire(add, s * w * 0.29, 0, 2 + tall, tall * 0.08, 0.26);
    });
    add(0, 0, 2 + tall * 0.52, w * 0.24, w * 0.14, 1.5, { skin: SKIN.lamp });
    if (rand() < 0.5) add(0, 0, 2 + tall * 0.3, w * 0.24, w * 0.14, 1.5, { skin: SKIN.glass });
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
  // 짓는 중인 건물 — 뼈대와 크레인
  (add, rand, w, tall) => {
    const done = tall * 0.7;
    add(0, 0, 0, w * 0.78, w * 0.78, done);
    add(0, 0, done, w * 0.28, w * 0.28, tall * 0.24, { skin: SKIN.bare });
    const step = 1.1;
    for (let z = done + step; z < tall * 0.88; z += step) add(0, 0, z, w * 0.76, w * 0.76, 0.16, { skin: SKIN.bare });
    [-1, 1].forEach((x) => [-1, 1].forEach((y) => add(x * w * 0.34, y * w * 0.34, done, 0.24, 0.24, tall * 0.18, { skin: SKIN.bare })));
    const h = tall * 1.05;
    add(w * 0.46, 0, 0, 0.42, 0.42, h, { skin: SKIN.cable });
    add(w * 0.46 - w * 0.3, 0, h, w * 1.1, 0.34, 0.36, { skin: SKIN.cable });
    add(w * 0.46 + w * 0.2, 0, h - 0.5, 0.7, 0.5, 0.6, { skin: SKIN.bare });
    add(w * 0.46, 0, h, 0.3, 0.3, 1.8 + rand(), { top: [0.1, 0.1], skin: SKIN.lamp });
  },
];

/** 도시를 짓는다 — 가운데로 갈수록 높고, 바깥은 아파트와 지붕 낮은 집이 모인다 */
export function build(rand: () => number, small: boolean): Part[] {
  const list: Part[] = [];
  const c = Math.cos(TOWN.turn);
  const s = Math.sin(TOWN.turn);
  /** 거리에 맞춘 자리 (a, b)에 건물 하나를 앉힌다. 물이나 비탈이면 짓지 않는다 */
  const stand = (a: number, b: number, make: (add: Add) => void, shore = 15) => {
    const u = a * c - b * s;
    const v = a * s + b * c;
    const g = groundAt(u, v);
    if (g.wet > 0.02 || Math.abs(u - river(v)) < shore || g.height > 26) return;
    const id = rand();
    make((da, db, z, w, d, tall, extra = {}) => {
      // 맨 아래 덩어리는 땅속까지 내려 비탈에서도 뜨지 않게
      const deep = z === 0 ? 1.5 : 0;
      list.push({
        shape: extra.shape ?? 'box',
        at: [u + da * c - db * s, v + da * s + db * c, g.height + z - deep],
        size: [w, d, tall + deep],
        top: extra.top ?? (extra.shape === 'twist' ? [1, 0] : [1, 1]),
        skin: extra.skin ?? SKIN.glass,
        foot: z - deep,
        rand: id,
      });
    });
  };
  const tree = (a: number, b: number) => stand(a, b, (add) => {
    const h = 0.9 + 0.7 * rand();
    add(0, 0, 0.3, 1 + 0.5 * rand(), 1 + 0.5 * rand(), h, { shape: 'round', top: [0.35, 0.35], skin: SKIN.tree });
  }, 9);
  const middle = (a: number, b: number, w: number, d: number, tall: number) => stand(a, b, (add) => {
    const kind = rand();
    if (kind < 0.35) {
      // 베란다가 있는 아파트
      add(0, 0, 0, w, d * 0.62, tall, { skin: SKIN.homes });
      roof(add, rand, 0, 0, tall, w, d * 0.62, !small);
    } else if (kind < 0.65) {
      // ㄱ자로 꺾인 건물
      add(0, -d * 0.28, 0, w, d * 0.44, tall, { skin: SKIN.stone });
      add(-w * 0.28, d * 0.2, 0, w * 0.44, d * 0.6, tall * 0.7, { skin: SKIN.stone });
      roof(add, rand, 0, -d * 0.28, tall, w, d * 0.44, !small);
    } else {
      // 낮은 단 위의 사무실
      add(0, 0, 0, w, d, tall * 0.3, { skin: SKIN.stone });
      add(0, 0, tall * 0.3, w * 0.76, d * 0.76, tall * 0.7, { skin: rand() < 0.5 ? SKIN.ribbon : SKIN.glass });
      roof(add, rand, 0, 0, tall, w * 0.76, d * 0.76, !small);
    }
  });
  const low = (a: number, b: number) => stand(a, b, (add) => {
    const w = 2.1 + 1.2 * rand();
    const d = 1.7 + 0.8 * rand();
    const h = 1.2 + 1.2 * rand();
    add(0, 0, 0, w, d, h, { skin: SKIN.stone });
    // 박공지붕 — 용마루가 긴 쪽으로 선다
    if (rand() < 0.75) add(0, 0, h, w * 1.1, d * 1.14, 0.9, { top: [1, 0.02], skin: SKIN.tile });
    else add(w * 0.2, 0, h, w * 0.35, d * 0.5, 0.6, { skin: SKIN.bare });
  });

  const n = 16;
  let kind = 0;
  for (let i = -n; i <= n; i += 1) {
    for (let j = -n; j <= n; j += 1) {
      const a = i * TOWN.block;
      const b = j * TOWN.block;
      const near = town(a * c - b * s, a * s + b * c);
      const luck = rand();
      if (near > 0.2 && Math.abs(a * c - b * s - river(a * s + b * c)) < 15) {
        // 강가는 나무가 선 산책길
        for (let k = 0; k < (small ? 6 : 16); k += 1) tree(a + (rand() - 0.5) * 9, b + (rand() - 0.5) * 9);
        continue;
      }
      if (near > 0.5) {
        const lift = ((near - 0.4) / 0.6) ** 0.8;
        if (luck < 0.07) {
          // 공원
          for (let k = 0; k < (small ? 7 : 14); k += 1) tree(a + (rand() - 0.5) * 8.6, b + (rand() - 0.5) * 8.6);
        } else if (luck < 0.45 + 0.3 * lift) {
          const tall = 14 + 56 * (0.25 + 0.75 * rand()) ** 1.6 * lift;
          stand(a, b, (add) => TOWERS[kind % TOWERS.length](add, rand, 7.6 + 1.6 * rand(), tall));
          // 이웃한 건물이 같은 모양이 되지 않게 차례를 건너뛴다
          kind += 1 + Math.floor(rand() * 3);
        } else {
          for (let k = 0; k < 4; k += 1) middle(a + (k % 2 ? 2.45 : -2.45), b + (k > 1 ? 2.45 : -2.45), 4.1, 4.1, 5 + 20 * rand() ** 1.5 * lift);
        }
      } else if (near > 0.05) {
        if (luck < 0.25 + near) {
          for (let k = 0; k < 2; k += 1) {
            if (rand() < 0.85) middle(a, b + (k ? 2.5 : -2.5), 8.4, 4.2, 3.5 + 14 * near * (0.4 + rand()));
          }
        } else {
          for (let k = 0; k < 6; k += 1) {
            if (rand() < (small ? 0.5 : 0.9) * Math.min(1, near * 4)) low(a + ((k % 3) - 1) * 3.1 + 0.4 * (rand() - 0.5), b + (k > 2 ? 2.4 : -2.4));
            else if (!small && rand() < 0.5) tree(a + ((k % 3) - 1) * 3.1, b + (k > 2 ? 2.4 : -2.4));
          }
        }
      }
    }
  }
  return [...list, ...bridges(c, s)];
}

/** 강을 건너는 다리 — 큰길을 따라 바닥과 주탑, 비스듬한 줄 */
function bridges(c: number, s: number): Part[] {
  const list: Part[] = [];
  for (let j = -9; j <= 13; j += 3) {
    const b = (j + 0.5) * TOWN.block;
    let from = 0;
    let to = 0;
    for (let a = -190; a <= 190; a += 1) {
      const u = a * c - b * s;
      const v = a * s + b * c;
      if (Math.abs(u - river(v)) < 15 && town(u, v) > 0.12) {
        if (!to) from = a;
        to = a;
      }
    }
    if (to > from) {
      const mid = (from + to) / 2;
      const long = to - from + 3;
      const add = (da: number, db: number, z: number, w: number, d: number, tall: number, skin: number, top: [number, number] = [1, 1]) => list.push({
        shape: 'box', at: [(mid + da) * c - (b + db) * s, (mid + da) * s + (b + db) * c, z], size: [w, d, tall], top, skin, foot: z, rand: 0.31,
      });
      add(0, 0, 1.5, long, 2, 0.4, SKIN.deck);
      [-1, 1].forEach((e) => {
        add(0, e * 1.05, 1.9, long * 0.94, 0.05, 8, SKIN.cable, [0.02, 1]);
        add(0, e * 1.05, 0, 0.6, 0.45, 10.6, SKIN.bare, [0.6, 0.8]);
      });
      add(0, 0, 9.4, 0.4, 2.3, 0.4, SKIN.lamp);
    }
  }
  return list;
}
