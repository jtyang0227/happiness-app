import { REACH, TOWN, build, groundAt, river, spread } from './overhead';

const dice = () => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };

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

  it('건물은 강 위에 서지 않고, 휴대폰에서는 덜 짓는다', () => {
    const all = build(dice(), false);
    all.forEach(([u, v]) => expect(Math.abs(u - river(v))).toBeGreaterThanOrEqual(13));
    expect(Math.max(...all.map((h) => h[2] + h[5]))).toBeGreaterThan(45);
    const few = build(dice(), true).length;
    expect(few).toBeLessThan(all.length);
    expect(all.length).toBeLessThan(9000);
  });
});
