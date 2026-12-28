import { describe, expect, it } from 'vitest';
import { CYCLE, GAP, GLADE, GROVE_R, LOOP, STALKS, glowAt, keepInside, stepTo, swarmAt, tourSpot } from './walk';

describe('반딧불 대숲 — 걷기와 시간표', () => {
  it('숲 밖으로 나가지 않는다', () => {
    const out = keepInside(300, -400);
    expect(Math.hypot(out.x, out.z)).toBeLessThanOrEqual(GROVE_R + GAP);
    expect(out.x).toBeGreaterThan(0);
    expect(out.z).toBeLessThan(0);
  });

  it('빈터에는 대나무가 없고, 줄기는 서로 붙어 있지 않다', () => {
    expect(STALKS.length).toBeGreaterThan(300);
    expect(STALKS.every((s) => Math.hypot(s.x, s.z) >= GLADE)).toBe(true);
    const near = STALKS.filter((s) => Math.hypot(s.x, s.z) < GROVE_R + 1);
    near.forEach((a, i) => near.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(GAP * 2)));
  });

  it('줄기를 뚫고 지나가지 않는다', () => {
    const s = STALKS.find((v) => Math.hypot(v.x, v.z) < GROVE_R - 1)!;
    const at = keepInside(s.x + 0.01, s.z);
    expect(Math.hypot(at.x - s.x, at.z - s.z)).toBeGreaterThanOrEqual(GAP - 1e-9);
    // 줄기를 가로질러 걸어도 줄기 안으로 들어가지 않는다
    let me = { x: s.x - 1, z: s.z + 0.05 };
    for (let n = 0; n < 200; n += 1) {
      me = stepTo(me, { x: s.x + 1, z: s.z + 0.05 }, 0.03);
      expect(Math.hypot(me.x - s.x, me.z - s.z)).toBeGreaterThanOrEqual(GAP - 1e-9);
    }
  });

  it('한 걸음은 정한 길이를 넘지 않는다', () => {
    let me = { x: 0, z: 2 };
    for (let n = 0; n < 300; n += 1) {
      const next = stepTo(me, { x: -6, z: -7 }, 0.05);
      expect(Math.hypot(next.x - me.x, next.z - me.z)).toBeLessThanOrEqual(0.05 + GAP * 2);
      me = next;
    }
    expect(Math.hypot(me.x + 6, me.z + 7)).toBeLessThan(GAP * 2 + 0.05);
  });

  it('제각각에서 한꺼번에로 갔다가 돌아오고, 한 바퀴 뒤에 되풀이한다', () => {
    const seen: string[] = [];
    for (let t = 0; t <= CYCLE; t += 1) {
      const g = glowAt(t);
      expect(g.sync).toBeGreaterThanOrEqual(0);
      expect(g.sync).toBeLessThanOrEqual(1);
      if (seen[seen.length - 1] !== g.name) seen.push(g.name);
    }
    expect(seen).toEqual(['하나둘', '물결', '한꺼번에', '물결', '하나둘']);
    expect(glowAt(17).sync).toBeCloseTo(glowAt(17 + CYCLE).sync);
  });

  it('자동 관람은 걸을 수 있는 자리 안에서 돌고 제자리로 돌아온다', () => {
    for (let t = 0; t <= LOOP; t += 1.5) {
      const p = tourSpot(t);
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(GROVE_R);
    }
    expect(tourSpot(0).x).toBeCloseTo(tourSpot(LOOP).x);
    expect(tourSpot(0).z).toBeCloseTo(tourSpot(LOOP).z);
  });
});

describe('가만히 서면 모이는 반딧불', () => {
  const none = { x: 0, z: 0, near: 0, together: 0 };
  const stand = (from: typeof none, me: { x: number; z: number }, seconds: number, start = 0) => {
    let s = from;
    for (let t = 0.05; t <= seconds + 1e-9; t += 0.05) s = swarmAt(s, me, start + t, 0.05);
    return s;
  };

  it('3초까지는 그대로, 그 뒤 다가와 10초쯤 한 박자가 된다', () => {
    const me = { x: 1, z: 2 };
    expect(stand(none, me, 2.9)).toMatchObject({ x: 1, z: 2, near: 0, together: 0 });
    expect(stand(none, me, 5.5).near).toBeCloseTo(0.5, 1);
    expect(stand(none, me, 7.9).together).toBe(0);
    expect(stand(none, me, 10.5)).toMatchObject({ near: 1, together: 1 });
  });

  it('걸으면 서 있던 자리에서 2초쯤에 걸쳐 흩어지고, 다 흩어진 뒤에야 새 자리로 간다', () => {
    let s = stand(none, { x: 0, z: 0 }, 12);
    let before = s.near;
    for (let n = 1; n <= 30; n += 1) {
      s = swarmAt(s, { x: n * 0.07, z: 0 }, 0, 0.05);
      expect(before - s.near).toBeLessThan(0.05);
      if (s.near > 0) expect(s.x).toBe(0);
      before = s.near;
    }
    s = stand(s, { x: 5, z: 5 }, 1);
    expect(s).toEqual({ x: 5, z: 5, near: 0, together: 0 });
  });
});
