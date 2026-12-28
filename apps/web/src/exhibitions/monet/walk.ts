/** 걷기 셈 — three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';
import { wrap } from './cycle';

/** 연못 둘레에 그림이 선 자리(반지름) */
export const ROOM_R = 7.5;
/** 그림의 아래·위 높이. 폭은 원작 비율(1365:1130) 그대로 */
export const LOW = 0.5;
export const HIGH = 5.1;
export const EYE = 1.6;
/** 붓 자국이 보일 만큼 다가갈 수 있다 */
export const MAX_R = ROOM_R - 1.3;
export const SPEED = 1.4;

/** 그림과 그림 사이의 각 */
export const ARC = Math.PI / 3;
/** 그림 한 점이 차지하는 각의 반 */
export const HALF = ((HIGH - LOW) * 1365) / 1130 / ROOM_R / 2;

/** 시각(그림 번호) → 방향. 들어서면 정면(−z)에 새벽 그림이 온다 */
export const angleAt = (sun: number) => -Math.PI / 2 + sun * ARC;

/** 연못 한가운데에서는 방향이 조금만 움직여도 크게 바뀐다 — 이 안에서는 시각을 바꾸지 않는다 */
export const CALM_R = 1.2;

/** 선 자리가 정하는 시각. 가운데에서는 null */
export function sunAt(x: number, z: number): number | null {
  if (Math.hypot(x, z) < CALM_R) return null;
  return wrap((Math.atan2(z, x) + Math.PI / 2) / ARC);
}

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

/** 자동 관람이 도는 길 — 그림마다 서고, 밤에도 한 번 선다 */
const STOPS = [0, 1, 2, 3, 4, 5, 5.52, 6];
const STAY = 6;
const WALK = 6;
export const TOUR = (STOPS.length - 1) * (STAY + WALK);

/** 자동 관람을 시작한 지 seconds초에 있을 시각 */
export function tourSun(seconds: number): number {
  const t = ((seconds % TOUR) + TOUR) % TOUR;
  const i = Math.floor(t / (STAY + WALK));
  const k = Math.max(0, (t - i * (STAY + WALK) - STAY) / WALK);
  return STOPS[i] + (STOPS[i + 1] - STOPS[i]) * k * k * (3 - 2 * k);
}

/** 그 시각까지 온 자동 관람의 초 — 가던 자리에서 이어 걷는다 */
export function tourFrom(sun: number): number {
  const u = wrap(sun);
  const i = STOPS.findIndex((s) => u < s) - 1;
  const k = (u - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
  return i * (STAY + WALK) + (k < 0.05 ? 0 : STAY + k * WALK);
}

export function tourSpot(sun: number): Spot {
  const a = angleAt(sun);
  return { x: Math.cos(a) * 1.7, z: Math.sin(a) * 1.7 };
}
