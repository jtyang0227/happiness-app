import { describe, expect, it } from 'vitest';
import { LOTTE, NAMSAN, REACH, ceiling, fromTown, knoll, landAt, namsan, river, shoreAt, toTown } from './city';
import { LAND } from './walk';

describe('두 서울의 땅', () => {
  it('거리에 맞춘 자리와 땅의 자리는 서로 되돌릴 수 있다', () => {
    [0, 1].forEach((side) => {
      const { u, v } = fromTown(30, 210, side);
      const { a, b } = toTown(u, v, side);
      expect(a).toBeCloseTo(30);
      expect(b).toBeCloseTo(210);
    });
  });

  it('남산은 앞에 서고, 한강은 그 너머를, 롯데월드타워는 강 건너에 있다', () => {
    expect(namsan(NAMSAN.u, NAMSAN.v)).toBeGreaterThan(45);
    expect(shoreAt(0, river(0))).toBeLessThan(0);
    expect(NAMSAN.v + NAMSAN.r).toBeLessThan(river(0));
    expect(LOTTE.v).toBeGreaterThan(river(LOTTE.u));
    expect(shoreAt(LOTTE.u, LOTTE.v)).toBeGreaterThan(20);
    expect(landAt(LOTTE.u, LOTTE.v, true)).toBeLessThan(1);
  });

  it('관람객의 언덕은 아래 서울에만 있고, 지붕의 처마보다 낮게 앞으로 내려간다', () => {
    expect(landAt(0, 0, false)).toBe(0);
    expect(landAt(0, 0, true)).toBeGreaterThan(30);
    for (let v = 0; v < 120; v += 4) {
      expect(LAND + knoll(0, v)).toBeLessThan(-3);
      expect(knoll(0, v + 4)).toBeLessThanOrEqual(knoll(0, v) + 1e-9);
    }
  });

  it('남산과 롯데월드타워로 트인 길에는 낮은 건물만, 양옆에는 높은 건물이 선다', () => {
    let side = 0;
    for (let k = 0.2; k < 0.75; k += 0.05) {
      expect(LAND + ceiling(LOTTE.u * k, LOTTE.v * k) * 1.12).toBeLessThan(-8);
      expect(LAND + ceiling(NAMSAN.u, NAMSAN.v * k) * 1.12).toBeLessThan(-8);
    }
    for (let v = 60; v < 300; v += 10) side = Math.max(side, ceiling(v, v), ceiling(-v, v));
    expect(side).toBeGreaterThan(40);
  });

  it('도시의 끝에는 산이 둘러선다', () => {
    let peak = 0;
    for (let f = 0; f < 6.28; f += 0.05) peak = Math.max(peak, landAt(Math.cos(f) * (REACH + 180), Math.sin(f) * (REACH + 180), false));
    expect(peak).toBeGreaterThan(45);
  });
});
