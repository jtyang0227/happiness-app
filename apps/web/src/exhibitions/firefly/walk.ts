/** 반딧불 대숲의 걷기 셈과 시간표 — three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';

/** 걸을 수 있는 숲의 반지름 */
export const GROVE_R = 12;
/** 대나무가 서 있는 넓이(반지름) */
export const SPREAD = 27;
/** 들어서는 자리 둘레의 빈터 */
export const GLADE = 3.2;
/** 대나무 줄기에서 이만큼은 떨어져 걷는다 */
export const GAP = 0.34;
export const EYE = 1.6;
export const SPEED = 1.4;
/** 반딧불이 제각각 깜빡이다 한꺼번에 깜빡이기까지 한 바퀴(초) */
export const CYCLE = 96;
/** 들어설 때의 시각 — 박자가 모이기 시작한다 */
export const START = 22;
/** 자동 관람이 숲을 한 바퀴 도는 시간(초) */
export const LOOP = 204;

export interface Stalk extends Spot {
  /** 키(m) */
  tall: number;
  /** 굵기(반지름, m) */
  thick: number;
  /** 기운 방향(라디안)과 정도 */
  turn: number;
  lean: number;
}

/** 자리마다 늘 같은 값 — 줄기 자리가 걷기 셈과 그리기에서 같아야 한다 */
const pick = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const CELL = 1.6;

/** 대나무 줄기 — 칸마다 하나씩, 조금씩 비켜 서 있다. 빈터와 군데군데는 비운다 */
export const STALKS: Stalk[] = (() => {
  const out: Stalk[] = [];
  const n = Math.ceil(SPREAD / CELL);
  for (let i = -n; i <= n; i += 1) {
    for (let j = -n; j <= n; j += 1) {
      const id = (i + 64) * 131 + (j + 64);
      const x = (i + (pick(id, 1) - 0.5) * 0.5) * CELL;
      const z = (j + (pick(id, 2) - 0.5) * 0.5) * CELL;
      const r = Math.hypot(x, z);
      if (r < GLADE || r > SPREAD || pick(id, 3) < 0.3) continue;
      out.push({ x, z, tall: 8 + pick(id, 4) * 4.5, thick: 0.036 + pick(id, 5) * 0.03, turn: pick(id, 6) * Math.PI * 2, lean: pick(id, 7) * 0.05 });
    }
  }
  return out;
})();

/** 걷는 자리에서 부딪칠 수 있는 줄기만 */
const NEAR = STALKS.filter((s) => Math.hypot(s.x, s.z) < GROVE_R + 1);

export function keepInside(x: number, z: number): Spot {
  const r = Math.hypot(x, z);
  let at = r <= GROVE_R ? { x, z } : { x: (x / r) * GROVE_R, z: (z / r) * GROVE_R };
  // 줄기를 뚫고 지나가지 않게 옆으로 비킨다 — 두 줄기 사이에 낄 때를 위해 두 번
  for (let pass = 0; pass < 2; pass += 1) {
    for (const s of NEAR) {
      const dx = at.x - s.x;
      const dz = at.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d < GAP) at = d < 1e-6 ? { x: s.x + GAP, z: s.z } : { x: s.x + (dx / d) * GAP, z: s.z + (dz / d) * GAP };
    }
  }
  return at;
}

export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
}

export interface Glow {
  /** 0 제각각 ~ 1 한꺼번에 */
  sync: number;
  name: '하나둘' | '물결' | '한꺼번에';
}

/** 제각각 깜빡이던 빛이 물결처럼 모였다가, 숲 전체가 한 박자로 깜빡이고, 다시 흩어진다 */
export function glowAt(seconds: number): Glow {
  const t = (((seconds % CYCLE) + CYCLE) % CYCLE) / CYCLE;
  const sync = (0.5 - 0.5 * Math.cos(t * Math.PI * 2)) ** 1.3;
  return { sync, name: sync < 0.3 ? '하나둘' : sync < 0.8 ? '물결' : '한꺼번에' };
}

/** 가만히 서면 이만큼 뒤부터 반딧불이 다가오고, 다 모인 뒤 한 박자가 된다(초) */
const NOTICE = 3;
const ARRIVE = 5;
const AGREE = 2;
/** 걸으면 흩어지는 시간(초) */
const SCATTER = 2;

export interface Swarm extends Spot {
  /** 0 제자리 ~ 1 모두 모임 */
  near: number;
  /** 0 제각각 ~ 1 한 박자 */
  together: number;
}

/** 멈춰 선 시간에 따라 모이고, 걸으면 서 있던 자리에서 흩어진다. 다 흩어진 뒤에야 새 자리로 옮겨 모인다 — 순간 이동하지 않게 */
export function swarmAt(was: Swarm, me: Spot, still: number, dt: number): Swarm {
  const here = was.near === 0 ? { x: me.x, z: me.z } : { x: was.x, z: was.z };
  const stays = still > 0 && Math.hypot(here.x - me.x, here.z - me.z) < 0.01;
  if (!stays) return { ...here, near: Math.max(0, was.near - dt / SCATTER), together: Math.max(0, was.together - (dt * 2) / SCATTER) };
  return {
    ...here,
    near: still < NOTICE ? Math.max(0, was.near - dt / SCATTER) : Math.min(1, was.near + dt / ARRIVE),
    together: still < NOTICE + ARRIVE ? was.together : Math.min(1, was.together + dt / AGREE),
  };
}

/** 자동 관람의 길 — 꽃잎 세 장 모양으로 빈터와 숲 안쪽을 오간다 */
export function tourSpot(seconds: number): Spot {
  const a = (seconds / LOOP) * Math.PI * 2;
  const r = 1.4 + 8.2 * (0.5 - 0.5 * Math.cos(3 * a));
  return { x: Math.sin(a) * r, z: Math.cos(a) * r };
}
