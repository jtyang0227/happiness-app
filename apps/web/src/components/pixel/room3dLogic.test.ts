import { describe, expect, it } from 'vitest';
import { hallLayout, hangFrame, key, solidSet, standOf } from './galleryLogic';
import {
  AVATAR_H, BODY, CELL, CHASE, WALL_H, angleGap, blockedAt, centerOf, chaseCam, chasePitch, chaseRun, clampZoom3d, frameSpot, frontFrame, holdAxes, spriteDir,
  startYaw, tileOf, turnToward, yawToward,
} from './room3dLogic';

const layout = hallLayout('hall2');
const solid = solidSet(layout);
const isSolid = (x: number, y: number) => x < 0 || y < 0 || x >= layout.grid.w || y >= layout.grid.h || solid.has(key(x, y));

describe('3D 방 계산', () => {
  it('칸 ↔ 미터', () => {
    expect(centerOf(0, 0)).toEqual([CELL / 2, CELL / 2]);
    expect(tileOf(...centerOf(7, 3))).toEqual({ x: 7, y: 3 });
  });

  it('바라보는 방향 — 북쪽이 0, 서쪽이 +', () => {
    expect(yawToward(0, -1)).toBeCloseTo(0);
    expect(yawToward(-1, 0)).toBeCloseTo(Math.PI / 2);
    expect(yawToward(1, 0)).toBeCloseTo(-Math.PI / 2);
    expect(angleGap(yawToward(0, 1), Math.PI)).toBeCloseTo(0);
  });

  it('돌기는 가까운 쪽으로, 한 번에 max까지만', () => {
    expect(turnToward(0, 1, 0.3)).toBeCloseTo(0.3);
    expect(turnToward(0, 0.2, 0.3)).toBeCloseTo(0.2);
    // 3.0 → -3.0 은 π를 넘어가는 쪽이 가깝다
    expect(turnToward(3.0, -3.0, 0.1)).toBeCloseTo(3.1);
  });

  it('방향키 — ↑↓는 걷기, ←→는 돌기, 둘을 같이 누르면 둘 다', () => {
    expect(holdAxes([0, -1])).toEqual({ fwd: 1, rot: 0 });
    expect(holdAxes([0, 1])).toEqual({ fwd: -1, rot: 0 });
    expect(holdAxes([-1, 0])).toEqual({ fwd: 0, rot: 1 });
    expect(holdAxes([0, -1], [1, 0])).toEqual({ fwd: 1, rot: -1 });
    expect(holdAxes(null)).toEqual({ fwd: 0, rot: 0 });
  });

  it('벽에는 몸 두께만큼 못 다가간다', () => {
    const [x, z] = centerOf(layout.spawn.x, layout.spawn.y);
    expect(blockedAt(isSolid, x, z)).toBe(false);
    const wall = layout.walls[0];
    const [wx, wz] = centerOf(wall.x, wall.y);
    expect(blockedAt(isSolid, wx, wz)).toBe(true);
    // 벽 칸 바로 옆 — 벽 쪽으로 몸 두께 안이면 막힌다
    expect(blockedAt(() => false, 1, 1)).toBe(false);
    expect(blockedAt((tx) => tx === 1, CELL - BODY / 2, 0.5)).toBe(true);
    expect(blockedAt((tx) => tx === 1, CELL - BODY * 1.5, 0.5)).toBe(false);
  });

  it('시작할 때는 앞이 트인 쪽을 본다', () => {
    const open = (x: number, y: number) => !(x === 5 && y >= 0 && y < 9);
    // 북쪽으로만 길게 트인 복도
    const yaw = startYaw({ grid: { w: 11, h: 9 } }, { x: 5, y: 8 }, open);
    expect(yaw).toBeCloseTo(0);
  });

  it('확대는 1~2.5, 반 단계씩', () => {
    expect(clampZoom3d(0.2)).toBe(1);
    expect(clampZoom3d(1.6)).toBe(1.5);
    expect(clampZoom3d(9)).toBe(2.5);
  });

  describe('액자 앞', () => {
    // 전시장 2의 벽 가운데 바닥과 닿은 곳에 한 점 건다
    const hung = (() => {
      for (const w of layout.walls) {
        const r = hangFrame(layout, w.x, w.y, 1);
        if (r && 'layout' in r) return r.layout;
      }
      throw new Error('걸 벽이 없다');
    })();
    const frame = hung.frames[0];
    const spot = frameSpot(frame, isSolid);

    it('보는 자리는 액자 앞 칸에서 뒤로 조금 물러난 곳이고, 걸어 들어갈 수 있다', () => {
      const stand = standOf(frame);
      const [sx, sz] = centerOf(stand.x, stand.y);
      expect(Math.hypot(spot.view[0] - sx, spot.view[1] - sz)).toBeLessThanOrEqual(CELL * 0.6 + 1e-9);
      expect(blockedAt(isSolid, spot.view[0], spot.view[1])).toBe(false);
    });

    it('보는 자리에서 액자를 보면 그 액자가 잡히고, 등지면 안 잡힌다', () => {
      expect(frontFrame([spot], spot.view[0], spot.view[1], spot.yaw)).toBe(0);
      expect(frontFrame([spot], spot.view[0], spot.view[1], spot.yaw + Math.PI)).toBe(-1);
    });

    it('멀리 있으면 안 잡힌다', () => {
      expect(frontFrame([spot], spot.view[0] + spot.d[0] * 4, spot.view[1] + spot.d[1] * 4, spot.yaw)).toBe(-1);
    });
  });
});

describe('3D 캐릭터 시점', () => {
  const open = () => false;

  it('뒤가 트여 있으면 원하는 만큼, 벽이 있으면 벽 앞까지만 물러선다', () => {
    expect(chaseRun(open, 5, 5, 0, 2.4)).toBeCloseTo(2.4);
    // 북쪽을 보고 서 있으면 카메라는 남쪽(+z)으로 물러선다 — 남쪽 칸이 벽이면 거의 못 물러선다
    const [x, z] = centerOf(3, 3);
    const wallSouth = (tx: number, ty: number) => ty >= 4;
    const run = chaseRun(wallSouth, x, z, 0, 2.4);
    expect(run).toBeGreaterThan(0.3);
    expect(run).toBeLessThan(CELL / 2);
    // 카메라 자리는 벽 칸에 들어가지 않는다
    expect(tileOf(x, z + run + 0.12).y).toBe(3);
    // 실제 전시장 — 어느 쪽을 봐도 카메라가 벽 속에 있지 않다
    const [sx, sz] = centerOf(layout.spawn.x, layout.spawn.y);
    for (const yaw of [0, 1, 2, 3, -1, -2]) {
      const r = chaseRun(isSolid, sx, sz, yaw, CHASE.far);
      expect(blockedAt(isSolid, sx + Math.sin(yaw) * r, sz + Math.cos(yaw) * r, 0.1)).toBe(false);
    }
  });

  it('카메라는 캐릭터 뒤 위쪽에서 내려다본다', () => {
    const cam = chaseCam(5, 5, 0, 0, CHASE.far);
    expect(cam.x).toBeCloseTo(5);
    expect(cam.z).toBeCloseTo(5 + CHASE.far);
    expect(cam.y).toBeGreaterThan(AVATAR_H);
    expect(cam.y).toBeLessThan(WALL_H);
    expect(cam.pitch).toBeCloseTo(CHASE.tilt);
    expect(cam.show).toBe(true);
    // 서쪽을 보면(yaw +90°) 카메라는 동쪽으로
    expect(chaseCam(5, 5, Math.PI / 2, 0, 2).x).toBeCloseTo(7);
  });

  it('벽을 등져 카메라가 바짝 붙으면 캐릭터를 숨기고, 올려다봐도 바닥 밑으로 가지 않는다', () => {
    expect(chaseCam(5, 5, 0, 0, 0.2).show).toBe(false);
    expect(chaseCam(5, 5, 0, 0.9, CHASE.far).y).toBeGreaterThanOrEqual(0.35);
    expect(chaseCam(5, 5, 0, -0.9, CHASE.far).y).toBeLessThanOrEqual(WALL_H - 0.3);
    expect(chasePitch(5)).toBe(0.6);
    expect(chasePitch(-5)).toBe(-1.2);
  });

  it('카메라에서 본 캐릭터 그림 — 같은 쪽이면 뒷모습, 마주 보면 앞모습', () => {
    expect(spriteDir(0, 0)).toBe('up');
    expect(spriteDir(Math.PI, 0)).toBe('down');
    expect(spriteDir(Math.PI / 2, 0)).toBe('left');
    expect(spriteDir(-Math.PI / 2, 0)).toBe('right');
    // 한 바퀴 넘어간 각도 같은 값
    expect(spriteDir(0.1, Math.PI * 2)).toBe('up');
    expect(spriteDir(-3.1, 3.1)).toBe('up');
  });
});
