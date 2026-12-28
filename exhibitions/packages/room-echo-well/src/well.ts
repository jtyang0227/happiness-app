/** 계단 우물의 모양과, 그 안에서 소리가 가는 길. 길이는 미터, y가 위다 */
export type Vec = readonly [number, number, number];

export const LEVELS = 13;
export const TREAD = 1.9;
export const RISE = 1.5;
/** 바닥 한 변의 절반 */
export const PIT = 4.2;
export const RIM = LEVELS * RISE;
export const CEILING = RIM + 12;
/** 맨 윗단의 끝 */
export const EDGE = PIT + LEVELS * TREAD;
/** 천장의 둥근 구멍 */
export const HOLE = { z: -3, radius: 9 };
export const COLUMN = { every: 6, half: 0.62, out: 3.4 };
export const WALL = 12;

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface Camera { eye: Vec; ahead: Vec; right: Vec; up: Vec; zoom: number }

/** 보는 사람은 맨 윗단에 서서 건너편 아래를 내려다본다. 세로 화면에서는 조금 더 높이, 더 깊이 본다 */
export function cameraFor(aspect: number): Camera {
  const tall = aspect < 1;
  const eye: Vec = tall ? [0, RIM + 3.4, EDGE + 1.2] : [0, RIM + 2.6, EDGE + 0.4];
  const ahead = unit(add(tall ? [0, 4.2, -9] : [0, 6.4, -10], eye, -1));
  const right = unit(cross(ahead, [0, 1, 0]));
  return { eye, ahead, right, up: cross(right, ahead), zoom: tall ? 0.86 : 0.74 };
}

/** 화면의 한 점(가운데 0, 세로 -1~1)이 바라보는 쪽 */
export const rayThrough = (c: Camera, x: number, y: number): Vec => unit(add(add(c.ahead, c.right, c.zoom * x), c.up, c.zoom * y));

/**
 * 벽까지의 거리. 울림을 셀 때만 쓰므로 단과 단 사이의 작은 층계는 뺐다.
 * 그림의 모양(shader.ts의 map)과 같은 치수를 쓴다.
 */
export function clearance([x, y, z]: Vec): number {
  const r = Math.max(Math.abs(x), Math.abs(z));
  const along = Math.abs(x) > Math.abs(z) ? z : x;
  const level = Math.floor(((r - PIT) * TREAD + y * RISE) / (TREAD * TREAD + RISE * RISE));
  let near = Infinity;
  for (let k = -1; k < 3; k++) {
    const i = clamp(level + k, 0, LEVELS);
    const a = PIT + i * TREAD - r, b = y - i * RISE;
    near = Math.min(near, Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0));
  }
  const half = COLUMN.every / 2;
  const column = Math.max(Math.abs(((((along + half) % COLUMN.every) + COLUMN.every) % COLUMN.every) - half), Math.abs(r - EDGE - COLUMN.out)) - COLUMN.half;
  const hole = Math.hypot(x, z - HOLE.z) - HOLE.radius;
  return Math.min(near, Math.max(column, RIM - 1 - y), EDGE + WALL - r, Math.max(CEILING - y, -hole));
}

export function facing(p: Vec): Vec {
  const e = 0.03;
  const slope = (i: 0 | 1 | 2) => {
    const a: [number, number, number] = [...p], b: [number, number, number] = [...p];
    a[i] += e;
    b[i] -= e;
    return clearance(a) - clearance(b);
  };
  return unit([slope(0), slope(1), slope(2)]);
}

/** from에서 dir로 나아가 처음 부딪히는 곳. 천장의 구멍으로 빠져나가면 null */
export function strike(from: Vec, dir: Vec, far = 90): { place: Vec; distance: number } | null {
  let distance = 0.05;
  for (let i = 0; i < 120 && distance < far; i++) {
    const place = add(from, dir, distance);
    if (place[1] > CEILING + 5) return null;
    const gap = clearance(place);
    if (gap < 0.01) return { place, distance };
    distance += gap * 0.95;
  }
  return null;
}

/** 귀에 닿은 메아리 하나. late는 초, pan은 왼쪽 -1에서 오른쪽 1 */
export interface Arrival { late: number; level: number; pan: number; bounce: number }

const SPEED_OF_SOUND = 343;
/** 돌에 한 번 부딪힐 때 남는 세기 */
const STONE = 0.8;

/** 한 자리에서 난 소리가 벽에 부딪히며 귀로 돌아오는 길을 센다 */
export function echoes(from: Vec, ear: Vec, rays: number, bounces = 6): Arrival[] {
  const found: Arrival[] = [];
  // 같은 자리에서는 늘 같은 울림이 나게, 흩어지는 방향도 정해 둔 순서로 고른다
  let seed = 7;
  const scatter = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let k = 0; k < rays; k++) {
    const y = 1 - (2 * (k + 0.5)) / rays, around = k * 2.39996, flat = Math.sqrt(1 - y * y);
    let dir: Vec = [flat * Math.cos(around), y, flat * Math.sin(around)];
    let at = from, gone = 0, level = 1;
    for (let bounce = 0; bounce < bounces; bounce++) {
      const hit = strike(at, dir);
      if (!hit) break;
      gone += hit.distance;
      level *= STONE;
      const back = Math.hypot(ear[0] - hit.place[0], ear[1] - hit.place[1], ear[2] - hit.place[2]);
      found.push({ late: (gone + back) / SPEED_OF_SOUND, level: level / (8 + back), pan: clamp((hit.place[0] - ear[0]) / Math.max(back, 0.1), -1, 1), bounce });
      const n = facing(hit.place);
      dir = unit(add(add(dir, n, -2 * dot(dir, n)), [scatter() * 0.35, scatter() * 0.35, scatter() * 0.35]));
      at = add(hit.place, n, 0.08);
    }
  }
  return found;
}

const PATH_LEVEL = 6;
const PACE = 1.05;

/** 여섯째 단을 도는 사람의 발. seconds는 걸은 시간 */
export function walkerAt(seconds: number): Vec {
  const r = PIT + (PATH_LEVEL + 0.45) * TREAD, side = 2 * r, y = PATH_LEVEL * RISE;
  // 처음에는 건너편에서 보인다
  const s = (seconds * PACE + side * 2.42) % (4 * side);
  const turn = Math.floor(s / side), q = s - turn * side - r;
  return turn === 0 ? [q, y, -r] : turn === 1 ? [r, y, q] : turn === 2 ? [-q, y, r] : [-r, y, -q];
}

/** 화면에 퍼지는 소리 하나 */
export interface Sound {
  place: Vec;
  born: number;
  loud: number;
  /** 줄 하나의 길이. 낮은 소리일수록 길다 */
  wave: number;
  /** 퍼지는 빠르기(m/s). 눈으로 따라가도록 실제보다 훨씬 느리다 */
  speed: number;
  life: number;
}

export const KNOCK_SPEED = 13;
/** 움직임 줄이기에서 소리가 멈춰 있는 거리 */
const STILL_REACH = 26;

/** 지금 소리의 앞자락이 간 거리와, 남은 밝기와, 남은 윤곽선 */
export function spread(s: Sound, now: number, calm: boolean): { reach: number; stay: number; edge: number } {
  const age = now - s.born;
  if (age < 0 || age > s.life) return { reach: 0, stay: 0, edge: 0 };
  if (calm) {
    const stay = smooth(0, 0.8, age) * (1 - smooth(s.life * 0.5, s.life, age));
    return { reach: Math.min(STILL_REACH, s.speed * s.life), stay, edge: stay * 0.6 };
  }
  const stay = 1 - smooth(s.life * 0.6, s.life, age);
  return { reach: s.speed * age, stay, edge: Math.exp(-age / (s.life * 0.42)) * stay };
}

/** 두드린 소리. 아래는 낮고 성기게, 위는 높고 촘촘하게 퍼진다 */
export const knockAt = (place: Vec, born: number): Sound => ({ place, born, loud: 1, wave: mix(1.5, 0.75, heightOf(place)), speed: KNOCK_SPEED, life: 9 });
export const scratchAt = (place: Vec, born: number): Sound => ({ place, born, loud: 0.42, wave: 0.5, speed: 11, life: 3.2 });
export const clapAt = (born: number): Sound => ({ place: [0, RIM + 1.5, EDGE - 1], born, loud: 1.5, wave: 1.1, speed: 15, life: 10 });
export const stepAt = (foot: Vec, born: number): Sound => ({ place: [foot[0], foot[1] + 0.05, foot[2]], born, loud: 0.3, wave: 0.34, speed: 6.5, life: 3.4 });
export const answerAt = (foot: Vec, born: number): Sound => ({ place: [foot[0], foot[1] + 0.1, foot[2]], born, loud: 0.85, wave: 0.6, speed: 12, life: 6 });
export const dropAt = (born: number): Sound => ({ place: [0, 0.05, -0.6], born, loud: 1.15, wave: 1.25, speed: 11, life: 10 });

/** 우물 바닥 0, 맨 윗단 1 */
export const heightOf = (place: Vec) => clamp(place[1] / RIM, 0, 1);
