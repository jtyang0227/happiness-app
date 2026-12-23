/**
 * 걷기 셈 — three.js 없이 돌아가는 부분만(단위 테스트 대상).
 * 보는 방향 yaw: 앞 = (−sin yaw, −cos yaw). 해피니스 3D 전시장(room3dLogic.ts)과 같은 약속.
 */
export const ROOM_R = 9;
export const ROOM_H = 9.5;
export const EYE = 1.6;
/** 벽과 샘에 이만큼까지만 다가간다 */
export const MAX_R = ROOM_R - 0.8;
export const MIN_R = 1.7;
export const SPEED = 1.5;

export interface Spot {
  x: number;
  z: number;
}

export const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export function turnToward(from: number, to: number, max: number) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
}

/** 둥근 방 안, 샘 밖으로 */
export function keepInside(x: number, z: number): Spot {
  const r = Math.hypot(x, z);
  if (r < 1e-6) return { x: 0, z: MIN_R };
  const k = Math.max(MIN_R, Math.min(MAX_R, r)) / r;
  return { x: x * k, z: z * k };
}

/** 누른 자리로 한 걸음. 샘이 가로막으면 가까운 쪽으로 돌아간다 */
export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  const near = Math.max(0, Math.min(1, -(from.x * dx + from.z * dz) / (d * d)));
  const gap = Math.hypot(from.x + dx * near, from.z + dz * near);
  if (gap >= MIN_R - 1e-3 || near === 0) return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
  // 샘 둘레에 닿는 접선 쪽으로 걷는다
  const r = Math.hypot(from.x, from.z);
  const side = from.x * dz - from.z * dx >= 0 ? 1 : -1;
  const toCenter = Math.atan2(-from.z, -from.x);
  const a = toCenter - side * Math.asin(Math.min(1, (MIN_R + 0.02) / r));
  return keepInside(from.x + Math.cos(a) * max, from.z + Math.sin(a) * max);
}

/** 자동 관람 — 지금 자리에서 샘을 끼고 천천히 돈다 */
export function tourStep(from: Spot, seconds: number, dt: number): Spot {
  const r = Math.hypot(from.x, from.z);
  const want = 5.4 + 1.7 * Math.sin(seconds * 0.05);
  const nr = r + Math.max(-0.35 * dt, Math.min(0.35 * dt, want - r));
  const a = Math.atan2(from.z, from.x) + (0.5 / Math.max(r, MIN_R)) * dt;
  return keepInside(Math.cos(a) * nr, Math.sin(a) * nr);
}
