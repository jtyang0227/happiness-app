import { REACH, TOWN, groundAt, spread } from './overhead';

describe('머리 위의 땅', () => {
  it('판의 칸은 가운데가 촘촘하고 끝까지 닿는다', () => {
    expect(spread(0)).toBe(0);
    expect(spread(1)).toBe(REACH);
    expect(spread(-1)).toBe(-REACH);
    expect(spread(0.1)).toBeLessThan(REACH * 0.1);
  });

  it('도시는 평평하고 둘레에는 높은 산이 선다', () => {
    let peak = 0;
    for (let u = -500; u <= 500; u += 8) {
      for (let v = -500; v <= 500; v += 8) {
        const g = groundAt(u, v);
        expect(g.height).toBeGreaterThanOrEqual(0);
        if (Math.hypot(u - TOWN.u, v - TOWN.v) < 60) expect(g.height).toBeLessThan(6);
        peak = Math.max(peak, g.height);
      }
    }
    expect(peak).toBeGreaterThan(60);
  });
});
