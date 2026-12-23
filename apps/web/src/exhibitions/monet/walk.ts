/** 걷기 셈 — three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';

export const ROOM_R = 7.5;
export const ROOM_H = 6.5;
export const EYE = 1.6;
/** 그림이 한눈에 들어오게 벽에 이만큼까지만 다가간다 */
export const MAX_R = ROOM_R - 1.3;
export const SPEED = 1.4;

/** 그림 한 점이 차지하는 각 */
export const ARC = Math.PI / 3;

/** 그림 번호(한가운데 기준) → 벽의 방향. 들어서면 정면(−z)에 둘째 그림 '수련'이 온다 */
export const angleAt = (sun: number) => -Math.PI / 2 + (sun - 1) * ARC;

export function keepInside(x: number, z: number): Spot {
  const r = Math.hypot(x, z);
  if (r <= MAX_R) return { x, z };
  return { x: (x / r) * MAX_R, z: (z / r) * MAX_R };
}

export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
}

/** 자동 관람 — 빛 받은 그림이 한눈에 들어오도록 방 가운데에서 조금 물러선 자리로 간다 */
export function tourSpot(sun: number): Spot {
  const a = angleAt(sun);
  return { x: -Math.cos(a) * 2.2, z: -Math.sin(a) * 2.2 };
}
