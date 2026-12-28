import { loopPhase, ramp } from '@exhibit/ui';

/** 모래밭 한 변의 길이. 방 안의 한 단위는 5m쯤이다 */
export const FIELD = 12;
/** 모래밭을 나눈 칸의 수(한 변) */
export const CELLS = 512;
/** 빛이 방을 한 번 지나가는 데 걸리는 시간 */
export const DAY_MS = 240_000;
/** 둥근 방의 반지름과 높이 */
export const ROOM = { radius: 6, height: 7.2 };

type Vec3 = readonly [number, number, number];
export const EYE: Vec3 = [0.5, 2.7, 5.5];
export const LOOK_AT: Vec3 = [-0.1, 1.55, -1.2];
/** 화면 세로 절반이 덮는 각의 탄젠트. 세로로 긴 화면에서는 더 넓게 본다 */
export const zoomFor = (aspect: number): number => (aspect < 1 ? 0.86 : 0.58);

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** 쉬고 있는 언덕의 높이. 앞비탈은 모래가 겨우 버티는 기울기에 가깝다 */
export function restHeight(x: number, z: number): number {
  const crest = -0.95 + 0.8 * Math.sin(x * 0.62 + 0.5) - 0.03 * x * x;
  const bend = 0.496 * Math.cos(x * 0.62 + 0.5) - 0.06 * x;
  const top = 2.05 * Math.exp(-(((x + 0.2) / 4.3) ** 2)) + 0.12;
  const s = z - crest;
  const dune = s < 0 ? top * Math.exp((-s * s) / 7.5) : Math.max(0, top - (0.6 * s) / Math.sqrt(1 + bend * bend));
  const floor = 0.16 * (noise(x * 0.45 + 3, z * 0.45 + 3) * 0.6 + noise(x * 0.95 + 9, z * 0.95) * 0.4) + 0.02 * noise(x * 3, z * 3);
  return dune + floor * ramp(1.2 - dune * 0.5, 0, 0.6);
}

/** 쉬는 언덕을 칸마다 담은 자료. 높이는 큰 자리와 작은 자리로 나눠 16비트에서도 매끈하다 */
export function restField(): Float32Array {
  const field = new Float32Array(CELLS * CELLS * 4);
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const h = restHeight(((i + 0.5) / CELLS - 0.5) * FIELD, ((j + 0.5) / CELLS - 0.5) * FIELD);
      const coarse = Math.floor(h * 8) / 8;
      field[(j * CELLS + i) * 4] = coarse;
      field[(j * CELLS + i) * 4 + 1] = h - coarse;
    }
  }
  return field;
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface Spot { x: number; z: number }

/** 화면의 한 점(세로 -1~1, 위가 1)에 보이는 모래의 자리. 벽이나 천장이면 null */
export function sandAt(x: number, y: number, aspect: number): Spot | null {
  const ahead = unit(minus(LOOK_AT, EYE));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const zoom = zoomFor(aspect);
  const d = unit([0, 1, 2].map((i) => ahead[i]! + (x * right[i]! + y * up[i]!) * zoom) as unknown as Vec3);
  for (let t = 0.1; t < 16; t += 0.03) {
    const px = EYE[0] + d[0] * t, py = EYE[1] + d[1] * t, pz = EYE[2] + d[2] * t;
    if (Math.hypot(px, pz) > ROOM.radius) return null;
    if (py < restHeight(px, pz)) return { x: px, z: pz };
  }
  return null;
}

export interface Daylight { /** 해가 좌우로 기운 정도. 음수면 해가 왼쪽 */ lean: number; /** 0이면 밤 */ strength: number }

/** 벽시계로 정하는 빛. 해가 왼쪽에서 오른쪽으로 가므로 빛 자리는 오른쪽에서 왼쪽으로 간다 */
export function daylightAt(nowMs: number): Daylight {
  const p = loopPhase(nowMs, DAY_MS);
  return { lean: -0.42 + 0.84 * p, strength: 0.06 + 0.94 * ramp(p, 0, 0.09) * (1 - ramp(p, 0.91, 1)) };
}

/** 모래밭을 왼쪽부터 여덟 구역으로 나눠 구역마다 내는 음(Hz). 실제 모래언덕이 우는 70~105Hz 안에서 골랐다 */
export const TONES = [73.4, 73.4, 73.4, 82.4, 82.4, 98, 98, 98] as const;

/** 구역마다 흐르는 모래의 양 → 소리의 크기(0~0.5) */
export const loudness = (flow: number): number => Math.min(0.5, (flow * 9) ** 1.1);

/** 지금 가장 크게 울리는 음. 거의 멎었으면 null */
export function leadingTone(flows: readonly number[]): number | null {
  let best = 0;
  flows.forEach((f, i) => { if (f > flows[best]!) best = i; });
  return (flows[best] ?? 0) > 0.004 ? TONES[best]! : null;
}

/** 손짓 하나를 촘촘한 점으로 나눈다. 빠르게 쓸어도 자국이 끊기지 않는다 */
export interface Stroke extends Spot { dx: number; dz: number }
export function strokeBetween(from: Spot, to: Spot): Stroke[] {
  const dx = to.x - from.x, dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  // 언덕 너머로 건너뛴 것은 쓴 것이 아니다
  if (length < 0.02 || length > 2) return [];
  const n = Math.ceil(length / 0.1);
  return Array.from({ length: n }, (_, i) => {
    const f = (i + 1) / n;
    return { x: from.x + dx * f, z: from.z + dz * f, dx: dx / length, dz: dz / length };
  });
}

/** 앞비탈 한 곳을 옆으로 쓰는 손짓. at은 0~1 */
export function sweepAcross(at: number, steps = 16): Stroke[] {
  const x0 = -3 + 4.2 * at;
  return Array.from({ length: steps }, (_, i) => ({ x: x0 + i * 0.11, z: 1.35 + 0.15 * Math.sin(i * 0.4), dx: 1, dz: 0 }));
}
