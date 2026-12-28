import { ISLAND, REACH, fromTown, groundAt, han, shoreAt, spread, toTown, town } from './overhead';

describe('머리 위의 땅', () => {
  it('판의 칸은 가운데가 촘촘하고 끝까지 닿는다', () => {
    expect(spread(0)).toBe(0);
    expect(spread(1)).toBe(REACH);
    expect(spread(-1)).toBe(-REACH);
    expect(spread(0.1)).toBeLessThan(REACH * 0.1);
  });

  it('도시의 동·북과 판의 자리는 서로 되돌릴 수 있다', () => {
    const { u, v } = fromTown(20, 88);
    const { a, b } = toTown(u, v);
    expect(a).toBeCloseTo(20);
    expect(b).toBeCloseTo(88);
  });

  it('석촌호수는 두 개로 나뉘고 서호 가운데 섬이 있으며, 한강은 그 북쪽을 지난다', () => {
    expect(shoreAt(-52, 54)).toBeLessThan(0);
    expect(shoreAt(44, 55)).toBeLessThan(0);
    expect(shoreAt(6, 55)).toBeGreaterThan(0);
    expect(shoreAt(ISLAND.a, ISLAND.b)).toBeGreaterThan(0);
    expect(shoreAt(0, han(0))).toBeLessThan(0);
    expect(han(0)).toBeGreaterThan(150);
  });

  it('도시는 평평하고 둘레에는 높은 산이 선다', () => {
    let peak = 0;
    for (let u = -500; u <= 500; u += 8) {
      for (let v = -500; v <= 500; v += 8) {
        const g = groundAt(u, v);
        expect(g.height).toBeGreaterThanOrEqual(0);
        const at = toTown(u, v);
        if (town(at.a, at.b) > 0.95) expect(g.height).toBeLessThan(6);
        peak = Math.max(peak, g.height);
      }
    }
    expect(peak).toBeGreaterThan(60);
  });
});
