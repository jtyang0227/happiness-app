/** 비 오는 들의 걷기 셈과 시간표 — three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';

/** 걸을 수 있는 들의 반지름 */
export const FIELD_R = 13;
export const EYE = 1.6;
export const SPEED = 1.5;
/** 비가 굵어졌다 가늘어지는 한 바퀴(초) */
export const CYCLE = 96;
/** 들어설 때의 시각 — 비가 제법 내린다 */
export const START = 30;
/** 자동 관람이 들을 한 바퀴 도는 시간(초) */
export const LOOP = 192;

export function keepInside(x: number, z: number): Spot {
  const r = Math.hypot(x, z);
  return r <= FIELD_R ? { x, z } : { x: (x / r) * FIELD_R, z: (z / r) * FIELD_R };
}

export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
}

export interface Rain {
  /** 0 가랑비 ~ 1 소나기 */
  amount: number;
  name: '가랑비' | '비' | '소나기';
}

/** 가랑비로 시작해 소나기가 되었다가 다시 잦아든다 */
export function rainAt(seconds: number): Rain {
  const t = (((seconds % CYCLE) + CYCLE) % CYCLE) / CYCLE;
  const amount = 0.18 + 0.82 * (0.5 - 0.5 * Math.cos(t * Math.PI * 2)) ** 1.5;
  return { amount, name: amount < 0.42 ? '가랑비' : amount < 0.8 ? '비' : '소나기' };
}

/** 놓은 뒤 비가 몰아치는 시간(초)과 빠르기 */
const RUSH = 0.7;
const RUSH_RATE = 2.4;

/** 비의 빠르기 — 붙잡으면 곧 0이 되고, 놓으면 한꺼번에 쏟아졌다가 제 빠르기 1로 돌아온다. since = 붙잡거나 놓은 뒤 흐른 시간 */
export function fallRate(rate: number, held: boolean, since: number, dt: number): number {
  if (held) return rate < 0.01 ? 0 : rate * Math.exp(-dt * 18);
  const rush = since < RUSH;
  const next = rate + ((rush ? RUSH_RATE : 1) - rate) * (1 - Math.exp(-dt * (rush ? 14 : 3)));
  return !rush && Math.abs(next - 1) < 0.005 ? 1 : next;
}

/** 자동 관람의 길 — 꽃잎 세 장 모양으로 돌며, 빗물이 스미는 가운데 곁을 세 번 지난다 */
export function tourSpot(seconds: number): Spot {
  const a = (seconds / LOOP) * Math.PI * 2;
  const r = 2.4 + 7.6 * (0.5 - 0.5 * Math.cos(3 * a));
  return { x: Math.sin(a) * r, z: Math.cos(a) * r };
}
