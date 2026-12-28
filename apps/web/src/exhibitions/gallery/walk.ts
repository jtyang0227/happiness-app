/** 긴 전시실의 걷기 셈 — three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';

export const HALL_W = 5.6;
export const HALL_H = 4.6;
export const EYE = 1.6;
export const SPEED = 1.5;
/** 같은 벽에서 그림과 그림 사이 */
export const GAP = 4.4;
/** 입구 뒤 벽 */
export const BACK = 3.2;
/** 벽 그림의 한가운데 높이 */
export const HANG = 1.72;
/** 끝 벽 큰 그림의 한가운데 높이 */
export const HANG_END = 2.15;
/** 들어서는 자리 */
export const START: Spot = { x: 0, z: 1.4 };

/** 벽에 거는 그림이 sides점일 때 끝 벽까지의 길이 */
export const hallLength = (sides: number) => 3.2 + Math.ceil(sides / 2) * GAP + 3.2;

export interface Place extends Spot {
  /** −1 왼쪽 벽, 1 오른쪽 벽, 0 끝 벽 */
  side: number;
}

/** i번 그림이 걸린 자리. 0번은 끝 벽, 1번부터 왼쪽·오른쪽 벽에 번갈아 건다(오른쪽은 반 칸 안쪽) */
export function placeOf(i: number, sides: number): Place {
  if (i === 0) return { x: 0, z: -hallLength(sides), side: 0 };
  const side = i % 2 ? -1 : 1;
  const row = Math.floor((i - 1) / 2);
  return { x: (side * HALL_W) / 2, z: -(3.2 + row * GAP + (side > 0 ? GAP / 2 : 0)), side };
}

/** 벽에 걸리는 크기(m) — 가로 2.0, 세로 1.7 안에 들어가게. 끝 벽 그림은 가로 4.2 */
export function sizeOf(i: number, ratio: number): { w: number; h: number } {
  if (i === 0) return { w: 4.2, h: 4.2 / ratio };
  const h = Math.min(1.7, 2.0 / ratio);
  return { w: h * ratio, h };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function keepInside(x: number, z: number, sides: number): Spot {
  return { x: clamp(x, -HALL_W / 2 + 0.9, HALL_W / 2 - 0.9), z: clamp(z, -hallLength(sides) + 2.6, BACK - 1) };
}

export const onFloor = (x: number, z: number, sides: number) => Math.abs(x) < HALL_W / 2 && z < BACK && z > -hallLength(sides);

export function stepTo(from: Spot, to: Spot, max: number, sides: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z, sides);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max, sides);
}

/** 자동 관람 — 그림 한 점 앞에 머무는 시간(초), 끝 벽 앞, 돌아오는 길 */
export const STOP = 10;
export const STOP_END = 16;
export const RETURN = 19;
export const tourLength = (sides: number) => sides * STOP + STOP_END + RETURN;

export interface Goal {
  /** 설 자리 */
  spot: Spot;
  /** 바라볼 곳 */
  look: Spot;
  pitch: number;
  /** 지금 보는 그림(돌아오는 길에는 −1) */
  work: number;
}

/** 자동 관람의 시간표 — 벽의 그림을 차례로 보고, 끝 벽의 큰 그림 앞에 섰다가, 입구로 돌아온다 */
export function tourGoal(seconds: number, sides: number): Goal {
  const all = tourLength(sides);
  const t = ((seconds % all) + all) % all;
  if (t < sides * STOP) {
    const work = Math.floor(t / STOP) + 1;
    const p = placeOf(work, sides);
    return { spot: { x: -p.side * 0.75, z: p.z }, look: p, pitch: 0.03, work };
  }
  const end = placeOf(0, sides);
  if (t < sides * STOP + STOP_END) return { spot: { x: 0, z: end.z + 6.2 }, look: end, pitch: 0.1, work: 0 };
  // 돌아올 때는 가는 쪽을 보고 걷다가, 마지막 3초에 다시 안쪽으로 돌아선다
  const turning = t > all - 3;
  return { spot: START, look: { x: 0, z: turning ? -30 : 30 }, pitch: 0, work: -1 };
}

/** 그림 속의 것을 찾았다고 보는 눈길 — 가까이서(m), 이만큼 어긋나지 않게(라디안), 이만큼 오래(초) */
const SEEK_FAR = 4.5;
const SEEK_ANGLE = (5 * Math.PI) / 180;
export const SEEK_TIME = 1.2;

/** 벽에 걸린 그림의 한 점 — px, py는 왼쪽 위에서 잰 비율 */
export function spotOn(i: number, ratio: number, px: number, py: number, sides: number): Spot & { y: number } {
  const p = placeOf(i, sides);
  const { w, h } = sizeOf(i, ratio);
  const along = (px - 0.5) * w;
  // 끝 벽에서는 오른쪽이 +x, 왼쪽 벽에서는 −z, 오른쪽 벽에서는 +z
  return { x: p.side ? p.x : along, y: (i ? HANG : HANG_END) + (0.5 - py) * h, z: p.z + p.side * along };
}

/** 화면 한가운데(고개가 향한 쪽)가 가리키는, 그림 속에서 찾을 것. 없으면 −1 */
export function soughtAt(
  eye: Spot & { y: number; yaw: number; pitch: number },
  pieces: { ratio: number; seek?: { x: number; y: number; r?: number } }[],
): number {
  const sides = pieces.length - 1;
  const flat = Math.cos(eye.pitch);
  const dir = [-Math.sin(eye.yaw) * flat, Math.sin(eye.pitch), -Math.cos(eye.yaw) * flat];
  return pieces.findIndex(({ ratio, seek }, i) => {
    if (!seek) return false;
    const at = spotOn(i, ratio, seek.x, seek.y, sides);
    const to = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
    const far = Math.hypot(...to);
    if (far > SEEK_FAR) return false;
    const off = Math.acos(Math.min(1, (to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2]) / far));
    return off < Math.max(SEEK_ANGLE, Math.atan2((seek.r ?? 0) * sizeOf(i, ratio).w, far));
  });
}

/** 보는 방향 2.4m 앞에서 가장 가까운 그림. 가까운 그림이 없으면 −1 */
export function workInView(x: number, z: number, yaw: number, sides: number): number {
  const lx = x - Math.sin(yaw) * 2.4;
  const lz = z - Math.cos(yaw) * 2.4;
  let best = -1;
  let near = 3.3;
  for (let i = 0; i <= sides; i += 1) {
    const p = placeOf(i, sides);
    const d = Math.hypot(p.x - lx, p.z - lz) * (i === 0 ? 0.6 : 1);
    if (d < near) { near = d; best = i; }
  }
  return best;
}
