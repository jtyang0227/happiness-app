/** 머리 위의 땅 — 내려오는 지구가 가까워지면 보이는 산맥과 서울 송파구의 모양(한강·탄천·석촌호수). three.js 없이 돌아가는 부분만(단위 테스트 대상). 길이는 m, (u, v)는 가장 가까운 점에서 동쪽·북쪽으로 잰 자리 */

/** 가까이 왔을 때 지구의 반지름. 실제보다 훨씬 작게 줄인 모형이라 산과 건물이 둥근 땅에 서 보인다 */
export const RADIUS = 1040;
/** 땅의 판이 덮는 반쪽 길이 */
export const REACH = 820;
/** 거리의 방향과 한 블록의 폭. 송파대로처럼 북쪽으로 갈수록 서쪽으로 조금 기운다 */
export const TOWN = { turn: 0.32, block: 12 };
const COS = Math.cos(TOWN.turn);
const SIN = Math.sin(TOWN.turn);
/** 거리에 맞춘 자리 (동, 북) ↔ 판의 자리 (u, v) */
export const toTown = (u: number, v: number) => ({ a: u * COS + v * SIN, b: v * COS - u * SIN });
export const fromTown = (a: number, b: number) => ({ u: a * COS - b * SIN, v: a * SIN + b * COS });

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

/** 매직아일랜드 — 석촌호수 서호에 뜬 섬 */
export const ISLAND = { a: -32, b: 54, w: 11, d: 7 };
/** 석촌호수 — 송파대로가 가운데를 지나 서호와 동호로 나뉜다. 둥근 네모꼴 */
const LAKES = [{ a: -32, b: 54, w: 30, d: 14 }, { a: 44, b: 55, w: 30, d: 13 }];
/** 한강 가운데의 북쪽 자리 · 탄천 가운데의 동쪽 자리 */
export const han = (a: number) => 192 + 9 * Math.sin(a / 80 + 0.4);
export const HAN = 25;
const tan = (b: number) => -136 + 7 * Math.sin(b / 34);

const oval = (a: number, b: number, o: { a: number; b: number; w: number; d: number }) => {
  const k = (Math.abs((a - o.a) / o.w) ** 2.6 + Math.abs((b - o.b) / o.d) ** 2.6) ** (1 / 2.6);
  return (k - 1) * Math.min(o.w, o.d);
};

/** 물가까지의 거리 — 물 위에서는 음수 */
export function shoreAt(a: number, b: number) {
  const lakes = Math.min(...LAKES.map((o) => oval(a, b, o) + 1.4 * Math.sin(a * 0.21) * Math.sin(b * 0.3)));
  const river = Math.abs(b - han(a)) - HAN;
  const stream = Math.max(Math.abs(a - tan(b)) - 4.5, b - 192);
  return Math.min(Math.max(lakes, -oval(a, b, ISLAND)), river, stream);
}

/** 올림픽공원 — 도시 한가운데의 빈 풀밭 */
export const PARK = { a: 112, b: 78, r: 33 };

/** 0 = 도시 바깥, 1 = 한가운데 */
export function town(a: number, b: number) {
  const songpa = Math.hypot(a * 0.72, b - 85) / 190;
  const north = Math.hypot((a + 45) * 0.6, b - 262) / 95;
  const green = ease(PARK.r - 6, PARK.r + 3, Math.hypot(a - PARK.a, b - PARK.b));
  return Math.max(0, 1 - Math.min(songpa, north + 0.25)) * green;
}

export interface Ground {
  height: number;
  /** 물에 잠긴 정도 0~1 */
  wet: number;
  town: number;
  /** 골짜기 0 ~ 산마루 1. 물 위에서는 물가 0 ~ 깊은 곳 1 */
  crest: number;
}

export function groundAt(u: number, v: number): Ground {
  const { a, b } = toTown(u, v);
  // 산은 도시를 둘러싼다 — 강 건너 동쪽의 아차산은 가까이 다가와 있다
  const far = Math.hypot(a * 0.85, (b - 105) * 0.95) + 95 * Math.exp(-(((a - 125) / 60) ** 2) - ((b - 285) / 62) ** 2);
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
  const range = ease(165, 290, far + 50 * noise(u / 60, v / 60 + 30) - 25);
  const bank = shoreAt(a, b);
  const valley = ease(0, 85, bank);
  const bay = ease(0.6, 0.72, noise(u / 300 + 3.3, v / 300 + 8.1)) * ease(360, 480, far);
  const height = (1.5 * noise(u / 30, v / 30) + range * (6 + 128 * ridge ** 1.3) * (0.12 + 0.88 * valley)) * (1 - bay);
  return { height: height * ease(0, 6, bank), wet: Math.max(1 - ease(-0.9, 0.9, bank), ease(0.4, 0.9, bay)), town: town(a, b), crest: bank < 0 ? Math.min(1, -bank / 14) : Math.min(1, ridge) };
}
