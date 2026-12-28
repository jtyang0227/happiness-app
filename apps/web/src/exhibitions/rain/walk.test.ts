import { describe, expect, it } from 'vitest';
import { CYCLE, FIELD_R, LOOP, fallRate, keepInside, rainAt, stepTo, tourSpot } from './walk';

describe('비 오는 들 — 걷기와 시간표', () => {
  it('들 밖으로 나가지 않는다', () => {
    expect(keepInside(3, 4)).toEqual({ x: 3, z: 4 });
    const out = keepInside(300, -400);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(FIELD_R);
    expect(out.x).toBeGreaterThan(0);
    expect(out.z).toBeLessThan(0);
  });

  it('한 걸음은 정한 길이를 넘지 않고 목표에 닿는다', () => {
    let me = { x: 0, z: 9 };
    const to = { x: -5, z: -6 };
    for (let n = 0; n < 400; n += 1) {
      const next = stepTo(me, to, 0.05);
      expect(Math.hypot(next.x - me.x, next.z - me.z)).toBeLessThanOrEqual(0.0501);
      me = next;
    }
    expect(me).toEqual(to);
  });

  it('가랑비에서 소나기로 갔다가 돌아오고, 한 바퀴 뒤에 되풀이한다', () => {
    const seen: string[] = [];
    for (let t = 0; t <= CYCLE; t += 1) {
      const r = rainAt(t);
      expect(r.amount).toBeGreaterThanOrEqual(0.18);
      expect(r.amount).toBeLessThanOrEqual(1);
      if (seen[seen.length - 1] !== r.name) seen.push(r.name);
    }
    expect(seen).toEqual(['가랑비', '비', '소나기', '비', '가랑비']);
    expect(rainAt(CYCLE + 7)).toEqual(rainAt(7));
    expect(rainAt(-5).amount).toBeCloseTo(rainAt(CYCLE - 5).amount);
  });

  it('자동 관람의 길은 들 안에 있고 걷는 빠르기를 넘지 않는다', () => {
    let before = tourSpot(0);
    for (let t = 0.5; t <= LOOP; t += 0.5) {
      const p = tourSpot(t);
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(FIELD_R);
      expect(Math.hypot(p.x - before.x, p.z - before.z) / 0.5).toBeLessThan(0.8);
      before = p;
    }
    expect(tourSpot(LOOP).x).toBeCloseTo(tourSpot(0).x);
    expect(tourSpot(LOOP).z).toBeCloseTo(tourSpot(0).z);
  });
});

describe('비 붙잡기', () => {
  const run = (rate: number, held: boolean, seconds: number) => {
    let r = rate;
    const seen = [r];
    for (let s = 1 / 60; s <= seconds; s += 1 / 60) seen.push(r = fallRate(r, held, s, 1 / 60));
    return seen;
  };

  it('꾹 누르면 0.2초 안에 거의 멈추고, 곧 완전히 멈춘다', () => {
    const seen = run(1, true, 1);
    expect(seen[12]).toBeLessThan(0.05);
    expect(seen[seen.length - 1]).toBe(0);
  });

  it('놓으면 한꺼번에 쏟아졌다가 제 빠르기로 돌아온다', () => {
    const seen = run(0, false, 5);
    expect(Math.max(...seen)).toBeGreaterThan(2);
    expect(seen[seen.length - 1]).toBe(1);
  });

  it('건드리지 않은 비는 제 빠르기 그대로다', () => {
    expect(fallRate(1, false, 99, 1 / 60)).toBe(1);
  });
});
