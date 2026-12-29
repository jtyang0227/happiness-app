import { describe, expect, it } from 'vitest';
import { NAMSAN, namsan } from './city';
import { BACK, CYCLE, FIRST, FRONT, LAND, ROOF, SIDE, START, TOUCH, keepInside, momentAt, onFloor, roofAt, stepTo, tourSpot } from './walk';

/** 장면의 시계 → 방의 시각 */
const at = (clock: number) => momentAt(clock - FIRST);

describe('인커전 — 걷기와 시간표', () => {
  it('지붕의 처마와 내림마루를 넘어가지 않는다', () => {
    for (let x = -30; x <= 30; x += 1.7) {
      for (let z = -30; z <= 30; z += 1.9) {
        const p = keepInside(x, z);
        expect(onFloor(p.x, p.z)).toBe(true);
        expect(Math.abs(p.x)).toBeLessThan(ROOF.side - 1);
        expect(p.z).toBeGreaterThan(ROOF.eave);
        expect(p.z).toBeLessThan(ROOF.ridge);
      }
    }
    let me = { x: 0, z: 0 };
    for (let n = 0; n < 400; n += 1) me = stepTo(me, { x: 50, z: -50 }, 0.1);
    expect(me).toEqual({ x: SIDE, z: FRONT });
  });

  it('지붕은 용마루에서 처마로 내려가고, 걷는 자리는 모두 처마보다 높다', () => {
    for (let z = FRONT; z < BACK; z += 0.5) {
      expect(roofAt(0, z + 0.5)).toBeGreaterThan(roofAt(0, z));
      expect(roofAt(0, z)).toBeGreaterThan(0);
    }
    // 처마의 모서리는 들린다
    expect(roofAt(ROOF.side, ROOF.eave)).toBeGreaterThan(roofAt(0, ROOF.eave) + 0.4);
  });

  it('멀리 떠 있다가 떨어져, 주고받고, 솟고, 부딪히고, 빛에 덮인 뒤 처음으로 돌아온다', () => {
    const seen: string[] = [];
    for (let t = 0; t < CYCLE; t += 0.5) {
      const { name } = momentAt(t);
      if (seen[seen.length - 1] !== name) seen.push(name);
    }
    expect(seen).toEqual(['멀리', '낙하', '포화', '발사', '충돌', '빛']);
    expect(momentAt(START)).toMatchObject({ name: '멀리', white: 0, boom: 0 });
    expect(momentAt(12).sky).toBeCloseTo(momentAt(12 + CYCLE).sky);
  });

  it('두 남산의 탑 끝은 정해 둔 순간에 맞닿는다', () => {
    const tip = LAND + namsan(NAMSAN.u, NAMSAN.v) + NAMSAN.tower;
    const gap = (clock: number) => at(clock).sky - (tip - LAND) - tip;
    expect(Math.abs(gap(TOUCH))).toBeLessThan(0.5);
    expect(gap(TOUCH - 12)).toBeGreaterThan(3);
    for (let t = 0.1; t < CYCLE; t += 0.1) expect(momentAt(t).sky).toBeLessThanOrEqual(momentAt(t - 0.1).sky + 1e-9);
  });

  it('흰빛은 번쩍이지 않고 천천히 덮이고, 시계가 되감기는 순간은 흰빛에 가려 보이지 않는다', () => {
    for (let t = 0; t < CYCLE; t += 0.1) {
      const now = momentAt(t);
      const next = momentAt(t + 0.1);
      (['drift', 'gold', 'white'] as const).forEach((k) => {
        expect(now[k]).toBeGreaterThanOrEqual(0);
        expect(now[k]).toBeLessThanOrEqual(1);
      });
      expect(Math.abs(next.white - now.white)).toBeLessThan(0.04);
      // 멀 때는 거리가 커서 차이 대신 비율로 튀었는지 본다
      if (Math.abs(next.clock - now.clock) > 0.5 || Math.abs(Math.log(next.sky / now.sky)) > 0.05) expect(Math.min(now.white, next.white)).toBeGreaterThan(0.99);
    }
  });

  it('자동 관람은 지붕 위에서 돌고 제자리로 돌아온다', () => {
    for (let t = 0; t <= CYCLE; t += 1) {
      const p = tourSpot(t);
      expect(keepInside(p.x, p.z)).toEqual(p);
    }
    expect(tourSpot(0).z).toBeCloseTo(tourSpot(CYCLE).z);
  });
});
