import { fromTown, groundAt, shoreAt, toTown } from './overhead';
import { BRIDGE, LOTTE, SKIN, build, loft } from './skyline';

const dice = () => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };

describe('머리 위 도시의 건물', () => {
  const all = build(dice(), false);

  it('건물은 물 위에 서지 않는다 — 물을 건너는 것은 다리뿐', () => {
    const over = all.filter((p) => {
      const { a, b } = toTown(p.at[0], p.at[1]);
      return groundAt(p.at[0], p.at[1]).wet > 0.5 && shoreAt(a, b) < -1;
    });
    expect(over.length).toBeGreaterThan(0);
    over.forEach((p) => expect(p.rand).toBe(BRIDGE));
  });

  it('롯데월드타워가 정해 둔 자리에 하나 서고, 다른 건물보다 훌쩍 높다', () => {
    const tower = all.filter((p) => p.shape === 'loft');
    const foot = fromTown(LOTTE.a, LOTTE.b);
    expect(tower).toHaveLength(1);
    expect(tower[0].at[0]).toBeCloseTo(foot.u);
    expect(tower[0].at[1]).toBeCloseTo(foot.v);
    const rest = Math.max(...all.map((p) => {
      const { a, b } = toTown(p.at[0], p.at[1]);
      return Math.hypot(a - LOTTE.a, b - LOTTE.b) < 25 ? 0 : p.at[2] + p.size[2];
    }));
    expect(tower[0].size[2]).toBeGreaterThan(rest * 1.6);
  });

  it('타워의 몸통은 빈틈없이 이어진다', () => {
    const { position, normal, uv, index } = loft(12, 8);
    expect(normal).toHaveLength(position.length);
    expect(uv).toHaveLength((position.length / 3) * 2);
    expect([...position, ...normal, ...uv].every(Number.isFinite)).toBe(true);
    expect(Math.max(...index)).toBeLessThan(position.length / 3);
  });

  it('높은 건물도 정해 둔 높이를 넘지 않고, 덩어리는 모두 크기가 있다', () => {
    const peak = Math.max(...all.map((p) => p.at[2] + p.size[2]));
    expect(peak).toBeGreaterThan(55);
    expect(peak).toBeLessThan(100);
    all.forEach((p) => p.size.forEach((x) => expect(x).toBeGreaterThan(0)));
  });

  it('겉과 모양을 고루 쓰고, 휴대폰에서는 덜 짓는다', () => {
    Object.values(SKIN).forEach((skin) => expect(all.some((p) => p.skin === skin)).toBe(true));
    (['box', 'round', 'loft'] as const).forEach((shape) => expect(all.some((p) => p.shape === shape)).toBe(true));
    const few = build(dice(), true).length;
    expect(few).toBeLessThan(all.length * 0.8);
    expect(all.length).toBeLessThan(14000);
  });
});
