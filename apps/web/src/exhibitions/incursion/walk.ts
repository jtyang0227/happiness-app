/** 인커전 — 지붕 위 걷기 셈·시간표. three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';
import { skyAt } from './planet';

export const EYE = 1.75;
export const SPEED = 1.3;
/** 멀리 있던 지구가 떨어져 부딪히고, 빛이 걷혀 다시 저녁으로 돌아오는 한 바퀴(초) */
export const CYCLE = 120;
/** 들어설 때의 시각 — 흰빛이 막 걷힌 뒤 */
export const START = 6.5;
/** 한 바퀴가 시작할 때의 시계. 장면의 시계는 여기서 90까지 흐른다 */
export const FIRST = -30;
/** 두 남산의 탑 끝이 맞닿는 순간(시계) */
export const TOUCH = 64;

/** 아래 도시의 땅 높이 — 지붕의 처마 끝이 0 */
export const LAND = -40;

/** 지붕 — 앞(−z)이 처마, 뒤(+z)가 용마루. 좌우 끝에는 내림마루가 있다 */
export const ROOF = { eave: -5.2, ridge: 9.6, side: 12 };
/** 걸을 수 있는 끝 */
export const SIDE = 9.8;
export const FRONT = -4.2;
export const BACK = 8.1;

/** 기와 면의 높이 — 용마루에서 가파르게 내려와 처마에서 눕고, 처마의 두 모서리는 들린다 */
export function roofAt(x: number, z: number) {
  const d = z - ROOF.eave;
  const lift = 0.62 * Math.min(1, Math.abs(x) / ROOF.side) ** 4 * Math.max(0, 1 - d / 9) ** 2;
  return 0.075 * d + 0.0058 * d * d + lift;
}

export function keepInside(x: number, z: number): Spot {
  return { x: Math.max(-SIDE, Math.min(SIDE, x)), z: Math.max(FRONT, Math.min(BACK, z)) };
}

export function onFloor(x: number, z: number) {
  return Math.abs(x) <= SIDE && z >= FRONT && z <= BACK;
}

export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
}

export type Stage = '멀리' | '낙하' | '포화' | '발사' | '충돌' | '빛';

export interface Moment {
  /** 장면의 시계(초) — 떨어지는 동안은 음수에서 시작하고, 흰빛 속에서 처음으로 돌아간다 */
  clock: number;
  /** 머리 위 도시의 땅 높이 */
  sky: number;
  /** 맞닿은 뒤로 흐른 시간. 그 전에는 0 */
  boom: number;
  /** 0~1: 땅의 조각이 떠오름 · 금빛 · 흰빛 */
  drift: number; gold: number; white: number;
  name: Stage;
}

const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 방의 시각에 맞는 장면 */
export function momentAt(seconds: number): Moment {
  const clock = FIRST + (((seconds % CYCLE) + CYCLE) % CYCLE);
  const name: Stage = clock < -4 ? '멀리' : clock < 22 ? '낙하' : clock < 42 ? '포화' : clock < 60 ? '발사' : clock < 82 ? '충돌' : '빛';
  return {
    clock,
    sky: skyAt(clock),
    boom: Math.max(0, clock - TOUCH),
    drift: ease(30, 62, clock),
    gold: ease(TOUCH + 0.5, 83, clock),
    white: clock < 0 ? 1 - ease(FIRST, FIRST + 6, clock) : ease(81, 89, clock),
    name,
  };
}

/** 자동 관람의 길 — 지붕 가운데를 느리게 오간다 */
export function tourSpot(seconds: number): Spot {
  const a = (seconds / CYCLE) * Math.PI * 2;
  return { x: 2.2 * Math.sin(a), z: 3.4 + 1.3 * Math.cos(a) };
}
