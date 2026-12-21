/**
 * 3D로 걷는 전시장의 셈 — three.js 없이 돌아가는 부분만(단위 테스트 대상).
 * 칸 (x, y) ↔ 미터 (x, z): 한 칸 1.25m(평면도 기준), 북쪽(y−)이 −z.
 * 보는 방향 yaw: 앞 = (−sin yaw, −cos yaw) — yaw 0이면 북쪽, +면 왼쪽으로 돈다.
 */
import type { GalleryFace, GalleryFrame, GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import { FACE_D, type WalkDir } from './galleryLogic';

/** 한 칸(m) */
export const CELL = 1.25;
/** 전시장 기본 벽 높이 */
export const WALL_H = 3.8;
/** 가벽 높이 — 천장에 닿지 않는다 */
export const PART_H = 2.9;
/** 눈높이 */
export const EYE = 1.6;
/** 몸 반지름 — 벽에 이만큼 못 다가간다 */
export const BODY = 0.3;

export type IsSolid = (x: number, y: number) => boolean;

export const centerOf = (x: number, y: number): [number, number] => [(x + 0.5) * CELL, (y + 0.5) * CELL];
export const tileOf = (wx: number, wz: number): GalleryPoint => ({ x: Math.floor(wx / CELL), y: Math.floor(wz / CELL) });

/** (dx, dz) 쪽을 바라보는 yaw */
export const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** from에서 to로 가장 짧게, 한 번에 max까지만 돈다 */
export function turnToward(from: number, to: number, max: number) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
}
export const angleGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export interface FrameSpot {
  /** 액자가 걸린 면의 가운데 */
  at: [number, number];
  /** 서서 보는 자리 — 관람 칸 가운데에서 한 발 물러선 곳(뒤가 막혀 있으면 조금만) */
  view: [number, number];
  /** 액자를 정면으로 보는 방향 */
  yaw: number;
  /** 액자가 보는 쪽(칸 단위) */
  d: [number, number];
}

export function frameSpot(f: Pick<GalleryFrame, 'x' | 'y' | 'face'>, isSolid: IsSolid): FrameSpot {
  const [dx, dy] = FACE_D[f.face];
  const [cx, cz] = centerOf(f.x, f.y);
  const [sx, sz] = centerOf(f.x + dx, f.y + dy);
  const back = isSolid(f.x + dx * 2, f.y + dy * 2) ? 0.2 : 0.6;
  return {
    at: [cx + (dx * CELL) / 2, cz + (dy * CELL) / 2],
    view: [sx + dx * CELL * back, sz + dy * CELL * back],
    yaw: Math.atan2(dx, dy),
    d: [dx, dy],
  };
}

/** 처음 바라볼 쪽 — 시작 자리에서 가장 멀리 트인 쪽(같으면 북쪽 먼저) */
export function startYaw(layout: Pick<GalleryLayout, 'grid'>, from: GalleryPoint, isSolid: IsSolid) {
  let best = 0;
  let bestRun = -1;
  for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) {
    let run = 0;
    while (run < layout.grid.w + layout.grid.h && !isSolid(from.x + dx * (run + 1), from.y + dy * (run + 1))) run += 1;
    if (run > bestRun) { bestRun = run; best = yawToward(dx, dy); }
  }
  return best;
}

/** 방향키 → 앞뒤(fwd)·돌기(rot). ↑↓는 걷기, ←→는 돌기 — 같이 누르면 걸으면서 돈다 */
export function holdAxes(main: WalkDir | null, alt: WalkDir | null = null) {
  let fwd = 0;
  let rot = 0;
  for (const d of [main, alt]) {
    if (!d) continue;
    if (d[1] && !fwd) fwd = -d[1];
    if (d[0] && !rot) rot = -d[0];
  }
  return { fwd, rot };
}

/** 네 귀퉁이 중 하나라도 막힌 칸에 걸치면 못 간다 */
export function blockedAt(isSolid: IsSolid, x: number, z: number, r = BODY) {
  for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
    if (isSolid(Math.floor((x + ox) / CELL), Math.floor((z + oz) / CELL))) return true;
  }
  return false;
}

/** 지금 앞에 두고 보고 있는 액자 번호 — 가까이(2.3m 안), 거의 정면에서, 그쪽을 보고 있을 때. 없으면 -1 */
export function frontFrame(spots: FrameSpot[], x: number, z: number, yaw: number) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let best = -1;
  let bestD = Infinity;
  spots.forEach((s, i) => {
    const px = x - s.at[0];
    const pz = z - s.at[1];
    const front = px * s.d[0] + pz * s.d[1];
    const dist = Math.hypot(px, pz);
    if (front <= 0.3 || dist >= 2.3) return;
    if (Math.abs(px * s.d[1] - pz * s.d[0]) >= 0.8) return;
    if (-(fx * s.d[0] + fz * s.d[1]) <= 0.6) return;
    if (dist < bestD) { best = i; bestD = dist; }
  });
  return best;
}

/** 3D 확대(카메라 줌) 범위 */
export const ZOOM3D_MIN = 1;
export const ZOOM3D_MAX = 2.5;
export const clampZoom3d = (z: number) => Math.max(ZOOM3D_MIN, Math.min(ZOOM3D_MAX, Math.round(z * 2) / 2));

// ── 캐릭터 시점(뒤에서 따라가는 카메라) ─────────────────────────────────
/** 캐릭터 키 — 도트 16줄 */
export const AVATAR_H = 1.3;
/**
 * aim: 카메라가 바라보는 높이(캐릭터 머리 조금 위 — 캐릭터가 화면 가운데 아래에 온다)
 * far·near: 캐릭터와의 거리(걸을 때·액자를 앞에 뒀을 때), tilt: 기본으로 숙인 각, hide: 이보다 가까우면 캐릭터를 숨긴다
 */
export const CHASE = { aim: 1.5, far: 3.2, near: 1.8, tilt: -0.2, hide: 0.55 } as const;

/** 캐릭터 시점에서 카메라가 실제로 숙인 각 — 끌어서 정한 pitch에 기본 숙임을 더한다 */
export const chasePitch = (pitch: number) => Math.max(-1.2, Math.min(0.6, CHASE.tilt + pitch));

/** 카메라가 캐릭터 뒤로 물러설 수 있는 거리(바닥 기준) — 벽·가벽에 닿기 전까지, 많아야 want */
export function chaseRun(isSolid: IsSolid, x: number, z: number, yaw: number, want: number, r = 0.12) {
  const bx = Math.sin(yaw);
  const bz = Math.cos(yaw);
  const n = Math.ceil(want / 0.1);
  let ok = 0;
  for (let i = 1; i <= n; i += 1) {
    const d = Math.min(want, i * 0.1);
    if (blockedAt(isSolid, x + bx * d, z + bz * d, r)) break;
    ok = d;
  }
  return ok;
}

/** 카메라 자리 — 캐릭터 뒤 run만큼, 높이는 aim을 지나는 시선에 맞춘다(바닥·천장 사이) */
export function chaseCam(x: number, z: number, yaw: number, pitch: number, run: number) {
  const p = chasePitch(pitch);
  return {
    x: x + Math.sin(yaw) * run,
    y: Math.max(0.35, Math.min(WALL_H - 0.3, CHASE.aim - Math.tan(p) * run)),
    z: z + Math.cos(yaw) * run,
    pitch: p,
    /** 카메라가 너무 가까우면(벽을 등졌을 때) 캐릭터가 화면을 가린다 — 숨긴다 */
    show: run / Math.cos(p) >= CHASE.hide,
  };
}

/** 카메라에서 본 캐릭터 그림 — 같은 쪽을 보면 뒷모습(up), 마주 보면 앞모습(down) */
export function spriteDir(face: number, camYaw: number): GalleryFace {
  const rel = Math.atan2(Math.sin(face - camYaw), Math.cos(face - camYaw));
  if (Math.abs(rel) <= Math.PI / 4) return 'up';
  if (Math.abs(rel) >= (Math.PI * 3) / 4) return 'down';
  return rel > 0 ? 'left' : 'right';
}
