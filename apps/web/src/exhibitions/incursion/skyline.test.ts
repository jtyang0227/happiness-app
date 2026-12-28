import { describe, expect, it } from 'vitest';
import { LOTTE, NAMSAN, knoll, landAt, namsan, shoreAt } from './city';
import { BRIDGE, SKIN, build, loft } from './skyline';
import { TOUCH, momentAt } from './walk';

const dice = () => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };

describe('두 서울의 건물', () => {
  const { both, above, below } = build(dice(), false);

  it('건물은 물 위에 서지 않는다 — 물을 건너는 것은 다리뿐', () => {
    const over = [...both, ...above].filter((p) => shoreAt(p.at[0], p.at[1]) < -1);
    expect(over.length).toBeGreaterThan(0);
    over.forEach((p) => expect(p.rand).toBe(BRIDGE));
  });

  it('관람객의 언덕에는 도시의 건물이 서지 않고, 그 자리의 건물은 머리 위 서울에만 선다', () => {
    both.forEach((p) => expect(knoll(p.at[0], p.at[1])).toBeLessThan(10));
    above.forEach((p) => expect(knoll(p.at[0], p.at[1])).toBeGreaterThan(0));
    below.forEach((p) => expect(p.skin).toBe(SKIN.tree));
  });

  it('롯데월드타워가 정해 둔 자리에 하나 서고, 둘레의 건물보다 훌쩍 높다', () => {
    const tower = both.filter((p) => p.shape === 'loft');
    expect(tower).toHaveLength(1);
    expect(tower[0].at.slice(0, 2)).toEqual([LOTTE.u, LOTTE.v]);
    const rest = Math.max(...both.map((p) => (Math.hypot(p.at[0] - LOTTE.u, p.at[1] - LOTTE.v) < 28 ? 0 : p.at[2] + p.size[2] - landAt(p.at[0], p.at[1], false))));
    expect(LOTTE.tall).toBeGreaterThan(rest * 1.3);
  });

  it('남산 위의 탑은 정해 둔 높이까지 빈틈없이 이어진다', () => {
    const base = namsan(NAMSAN.u, NAMSAN.v);
    const tower = both.filter((p) => p.at[0] === NAMSAN.u && p.at[1] === NAMSAN.v).sort((p, q) => p.at[2] - q.at[2]);
    let top = base;
    tower.forEach((p) => {
      expect(p.at[2]).toBeLessThanOrEqual(top + 0.01);
      top = Math.max(top, p.at[2] + p.size[2]);
    });
    expect(top - base).toBeCloseTo(NAMSAN.tower);
    // 부딪히기 전까지 두 도시의 건물은 서로 닿지 않는다
    const peak = Math.max(...both.map((p) => p.at[2] + p.size[2]));
    expect(peak * 2 - 40).toBeLessThan(momentAt(TOUCH - 10).sky + 40);
  });

  it('타워의 몸통은 빈틈없이 이어진다', () => {
    const { position, normal, uv, index } = loft(12, 8);
    expect(normal).toHaveLength(position.length);
    expect(uv).toHaveLength((position.length / 3) * 2);
    expect([...position, ...normal, ...uv].every(Number.isFinite)).toBe(true);
    expect(Math.max(...index)).toBeLessThan(position.length / 3);
  });

  it('겉을 고루 쓰고, 가까운 것부터 놓고, 휴대폰에서는 덜 짓는다', () => {
    const all = [...both, ...above];
    Object.values(SKIN).forEach((skin) => expect(all.some((p) => p.skin === skin)).toBe(true));
    all.forEach((p) => {
      p.size.forEach((x) => expect(x).toBeGreaterThan(0));
      expect(p.turn).toBeGreaterThanOrEqual(0);
      expect(p.turn).toBeLessThan(Math.PI);
    });
    const far = (i: number) => Math.hypot(both[i].at[0], both[i].at[1]);
    for (let i = 1; i < both.length; i += 97) expect(far(i)).toBeGreaterThan(far(i - 1) - 1e-6);
    const few = build(dice(), true);
    expect(few.both.length + few.above.length).toBeLessThan(all.length * 0.55);
    expect(all.length).toBeLessThan(60000);
  });
});
