import { groundAt, river } from './overhead';
import { SKIN, build } from './skyline';

const dice = () => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };

describe('머리 위 도시의 건물', () => {
  const all = build(dice(), false);

  it('건물은 강 위에 서지 않는다 — 강을 건너는 것은 다리뿐', () => {
    const over = all.filter((p) => groundAt(p.at[0], p.at[1]).wet > 0.5);
    expect(over.length).toBeGreaterThan(0);
    over.forEach((p) => expect(p.rand).toBe(0.31));
    all.filter((p) => p.rand !== 0.31).forEach((p) => expect(Math.abs(p.at[0] - river(p.at[1]))).toBeGreaterThan(8));
  });

  it('높은 건물도 정해 둔 높이를 넘지 않고, 덩어리는 모두 크기가 있다', () => {
    const peak = Math.max(...all.map((p) => p.at[2] + p.size[2]));
    expect(peak).toBeGreaterThan(55);
    expect(peak).toBeLessThan(100);
    all.forEach((p) => p.size.forEach((x) => expect(x).toBeGreaterThan(0)));
  });

  it('겉과 모양을 고루 쓰고, 휴대폰에서는 덜 짓는다', () => {
    Object.values(SKIN).forEach((skin) => expect(all.some((p) => p.skin === skin)).toBe(true));
    (['box', 'round', 'twist'] as const).forEach((shape) => expect(all.some((p) => p.shape === shape)).toBe(true));
    const few = build(dice(), true).length;
    expect(few).toBeLessThan(all.length * 0.8);
    expect(all.length).toBeLessThan(14000);
  });
});
