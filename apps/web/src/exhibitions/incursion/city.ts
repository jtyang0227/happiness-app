/**
 * 두 서울의 땅 — 남산, 한강, 거리의 방향, 관람객이 선 언덕. three.js 없이 돌아가는 부분만(단위 테스트 대상).
 * 자리는 (u, v): u = 오른쪽, v = 관람객이 바라보는 쪽(남쪽). 길이 1은 약 5m — 널리 알려진 자리를 줄여 옮긴 상상의 도시다.
 */

/** 한 블록의 폭과 거리의 방향 — 강북과 강남이 다르다 */
export const BLOCK = 12;
export const TURNS = [0.14, -0.3];

/** 가운데의 산과 그 위의 탑 — 아래 탑과 위 탑의 끝이 맞닿는 자리 */
export const NAMSAN = { u: 0, v: 262, r: 100, top: 51, tower: 42 };
/** 강 — 가운데 줄과 반쪽 폭 */
export const RIVER = 27;
export const river = (u: number) => 404 + 16 * Math.sin(u / 120 + 0.5) + 0.0002 * u * u;
/** 롯데월드타워 — 강 건너. 둘레의 건물보다 훌쩍 높다 */
export const LOTTE = { u: -128, v: 486, w: 17, tall: 112 };
/** 도시가 닿는 끝. 그 너머는 산이다 */
export const REACH = 940;

const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function spot(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = ease(0, 1, x - i);
  const b = ease(0, 1, y - j);
  return (spot(i, j) * (1 - a) + spot(i + 1, j) * a) * (1 - b) + (spot(i, j + 1) * (1 - a) + spot(i + 1, j + 1) * a) * b;
}
/** 접힌 잡음 — 산등성이와 골짜기 */
function ridge(x: number, y: number) {
  let sum = 0;
  let size = 0.55;
  let last = 1;
  for (let i = 0; i < 4; i += 1) {
    const r = (1 - Math.abs(2 * noise(x * 2.03 ** i + i * 17, y * 2.03 ** i + i * 5) - 1)) ** 2;
    sum += r * size * last;
    last = Math.min(1, r * 1.5);
    size *= 0.48;
  }
  return sum;
}

/** 관람객이 선 언덕 — 앞으로는 마을을 지나 도시로 내려가고, 뒤로는 산으로 이어진다 */
export function knoll(u: number, v: number) {
  const behind = ease(0, 130, -v);
  const away = v < 0 ? Math.abs(u) / (118 + 120 * behind) + 0.16 * behind * (noise(u / 40, v / 40) - 0.5) : Math.hypot(u / 118, v / 74);
  const top = 1 - ease(0.03 + 0.2 * behind, 0.9 + 0.1 * behind, away);
  return top * (35.6 + ease(14, 230, -v) * (30 + 78 * ridge(u / 95 + 2.4, v / 95)));
}

/** 가운데의 산 */
export function namsan(u: number, v: number) {
  // 산자락은 둥글지 않고 골짜기를 따라 들고 난다
  const f = Math.atan2(v - NAMSAN.v, u - NAMSAN.u);
  const skirt = 0.74 + 0.5 * noise(3 + 2.1 * Math.cos(f), 7 + 2.1 * Math.sin(f));
  const d = Math.hypot((u - NAMSAN.u) * 0.82, v - NAMSAN.v) / (NAMSAN.r * skirt);
  if (d > 1.12) return 0;
  const dome = (1 - ease(0, 1.05, d)) ** 1.12;
  const cut = ridge(u / 46 + 3, v / 46);
  return NAMSAN.top * dome * (1 + (0.34 * cut - 0.2) * ease(0.05, 0.4, d)) + 1.4 * ease(1.1, 0.8, d) * noise(u / 9, v / 9);
}

/** 도시를 두른 먼 산 */
export function range(u: number, v: number) {
  const d = Math.hypot(u, v);
  const near = ease(REACH - 90, REACH + 130, d + 90 * noise(u / 160, v / 160));
  return near * (16 + 92 * ridge(u / 250 + 1.7, v / 250) ** 1.25);
}

/** 땅의 높이. 관람객이 선 언덕은 아래 서울에만 있다 */
export function landAt(u: number, v: number, below: boolean) {
  const bank = Math.abs(v - river(u)) - RIVER;
  const hills = Math.max(namsan(u, v), range(u, v)) * ease(0, 40, bank);
  return Math.max(hills, below ? knoll(u, v) : 0);
}

/** 물가까지의 거리 — 물 위에서는 음수 */
export const shoreAt = (u: number, v: number) => Math.abs(v - river(u)) - RIVER;

/** 거리에 맞춘 자리 (a, b) ↔ (u, v). side 0 = 강북, 1 = 강남 */
export function toTown(u: number, v: number, side: number) {
  const c = Math.cos(TURNS[side]);
  const s = Math.sin(TURNS[side]);
  return { a: u * c + v * s, b: v * c - u * s };
}
export function fromTown(a: number, b: number, side: number) {
  const c = Math.cos(TURNS[side]);
  const s = Math.sin(TURNS[side]);
  return { u: a * c - b * s, v: a * s + b * c };
}

/**
 * 그 자리에 지을 수 있는 높이. 관람객의 앞에서 남산과 롯데월드타워가 가려지지 않게 가운데는 낮고, 양옆은 높이 솟는다
 */
export function ceiling(u: number, v: number) {
  const d = Math.hypot(u, v);
  const cluster = noise(u / 62 + 8, v / 62 + 2);
  if (v < 0) return 16 + 40 * cluster ** 2;
  const angle = Math.atan2(u, Math.max(1, v));
  if (v > river(u)) return 13 + 46 * ease(0.42, 0.85, cluster) + (Math.hypot(u - LOTTE.u, v - LOTTE.v) < 60 ? -8 : 0);
  // 롯데월드타워 쪽으로 트인 길
  const lane = ease(0.045, 0.11, Math.abs(angle - Math.atan2(LOTTE.u, LOTTE.v)));
  const open = ease(0.2, 0.52, Math.abs(angle)) * ease(40, 90, d);
  return (15 + 9 * cluster + open * (18 + 34 * cluster)) * (0.72 + 0.28 * lane);
}
