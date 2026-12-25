/** 머리 위의 땅 — 내려오는 지구가 가까워지면 보이는 산맥·강·도시의 모양. three.js 없이 돌아가는 부분만(단위 테스트 대상). 길이는 m, (u, v)는 가장 가까운 점에서 잰 자리 */

/** 가까이 왔을 때 지구의 반지름. 실제보다 훨씬 작게 줄인 모형이라 산과 건물이 둥근 땅에 서 보인다 */
export const RADIUS = 1040;
/** 땅의 판이 덮는 반쪽 길이 */
export const REACH = 820;
/** 도시의 가운데와 거리의 방향 */
export const TOWN = { u: 6, v: 74, turn: 0.32, block: 12 };

/** 판의 칸(-1~1) → 자리. 가운데는 촘촘하고 끝은 성기다 */
export const spread = (s: number) => 160 * s + 660 * s ** 3;

const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function spot(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = ease(0, 1, x - i);
  const b = ease(0, 1, y - j);
  return (spot(i, j) * (1 - a) + spot(i + 1, j) * a) * (1 - b) + (spot(i, j + 1) * (1 - a) + spot(i + 1, j + 1) * a) * b;
}

/** 강 가운데의 u */
export const river = (v: number) => -34 + 26 * Math.sin(v / 62) + 14 * Math.sin(v / 27 + 1);

/** 0 = 도시 바깥, 1 = 한가운데 */
export function town(u: number, v: number) {
  const main = Math.hypot((u - TOWN.u) * 0.85, v - TOWN.v) / 150;
  const next = Math.hypot(u + 270, v - 60) / 90;
  return Math.max(0, 1 - Math.min(main, next + 0.25));
}

export interface Ground {
  height: number;
  /** 물에 잠긴 정도 0~1 */
  wet: number;
  town: number;
  /** 골짜기 0 ~ 산마루 1 */
  crest: number;
}

export function groundAt(u: number, v: number): Ground {
  const far = Math.hypot((u - TOWN.u) * 0.9, v - TOWN.v);
  // 산등성이 — 접힌 잡음을 겹쳐 골짜기와 능선을 만든다
  const bend = 40 * noise(u / 120 + 9, v / 120);
  let ridge = 0;
  let size = 0.5;
  let step = 1 / 105;
  let last = 1;
  for (let i = 0; i < 6; i += 1) {
    const r = (1 - Math.abs(2 * noise((u + bend) * step + i * 17, (v - bend) * step + i * 5) - 1)) ** 2;
    ridge += r * size * last;
    last = Math.min(1, r * 1.6);
    size *= 0.47;
    step *= 2.07;
  }
  const range = ease(100, 235, far + 50 * noise(u / 60, v / 60 + 30) - 25);
  const bank = Math.abs(u - river(v));
  const valley = ease(8, 95, bank);
  const bay = ease(0.6, 0.72, noise(u / 300 + 3.3, v / 300 + 8.1)) * ease(330, 460, far);
  const height = (1.5 * noise(u / 30, v / 30) + range * (6 + 128 * ridge ** 1.3) * (0.12 + 0.88 * valley)) * (1 - bay);
  return { height: height * ease(5, 14, bank), wet: Math.max(1 - ease(6, 9, bank), ease(0.4, 0.9, bay)), town: town(u, v), crest: Math.min(1, ridge) };
}

/** 건물 한 채 — 자리와 땅 높이, 폭·깊이·높이, 저마다 다른 값 */
export type House = [u: number, v: number, base: number, width: number, depth: number, tall: number, rand: number];

/** 도시를 짓는다 — 가운데로 갈수록 높고, 바깥은 낮은 집이 모인다 */
export function build(rand: () => number, small: boolean): House[] {
  const list: House[] = [];
  const c = Math.cos(TOWN.turn);
  const s = Math.sin(TOWN.turn);
  const put = (a: number, b: number, w: number, d: number, tall: number) => {
    const u = a * c - b * s;
    const v = a * s + b * c;
    const g = groundAt(u, v);
    if (g.wet > 0.02 || Math.abs(u - river(v)) < 13 || g.height > 26) return;
    const r = rand();
    list.push([u, v, g.height - 1.5, w, d, tall + 1.5, r]);
    // 높은 건물은 위로 갈수록 좁아진다
    if (tall > 24) list.push([u, v, g.height + tall - 0.5, w * 0.66, d * 0.66, tall * 0.2 + 0.5, r]);
    if (tall > 34) list.push([u, v, g.height + tall * 1.2 - 0.5, w * 0.1, d * 0.1, tall * 0.26, r]);
  };
  const n = 32;
  for (let i = -n; i <= n; i += 1) {
    for (let j = -n; j <= n; j += 1) {
      const a = i * TOWN.block;
      const b = j * TOWN.block;
      const near = town(a * c - b * s, a * s + b * c);
      if (near > 0.05) {
        if (near > 0.5) {
          // 한 블록에 한 채, 또는 가늘게 나뉜 두세 채
          const tall = () => 7 + 62 * rand() ** 2 * ((near - 0.4) / 0.6) ** 0.8;
          const cut = rand();
          if (cut < 0.3) put(a, b, 5.5 + 2.6 * rand(), 5.5 + 2.6 * rand(), tall());
          else if (cut < 0.94) {
            for (let k = 0; k < 4; k += 1) {
              if (rand() < (small ? 0.72 : 0.88)) put(a + (k % 2 ? 2.2 : -2.2), b + (k > 1 ? 2.2 : -2.2), 2.6 + 1.3 * rand(), 2.6 + 1.3 * rand(), tall() * 0.8);
            }
          }
        }
        else {
          for (let k = 0; k < 4; k += 1) {
            const keep = rand() < (small ? 0.45 : 0.95) * Math.min(1, near * 3.5);
            const w = 2.2 + 1.7 * rand();
            if (keep) put(a + (k % 2 ? 2.2 : -2.2), b + (k > 1 ? 2.2 : -2.2), w, 2.2 + 1.7 * rand(), 2 + 12 * near * rand() + 3 * rand());
          }
        }
      }
    }
  }
  return list;
}
