import { describe, expect, it } from 'vitest';
import { CYCLE, dropAt, moodAt } from '../src/cycle';
import { MAX_R, MIN_R, keepInside, stepTo, tourStep, turnToward } from '../src/walk';

const radius = (p: { x: number; z: number }) => Math.hypot(p.x, p.z);

describe('시계', () => {
  it('한 바퀴의 끝과 처음이 이어진다', () => {
    const a = moodAt(CYCLE - 0.001);
    const b = moodAt(CYCLE + 0.001);
    for (const k of ['well', 'rise', 'drops'] as const) expect(a[k]).toBeCloseTo(b[k], 3);
  });
  it('갑자기 뛰는 순간이 없다', () => {
    for (let t = 0; t < CYCLE; t += 0.1) expect(Math.abs(moodAt(t + 0.1).rise - moodAt(t).rise)).toBeLessThan(0.01);
  });
  it('물방울은 같은 칸이면 같고, 방 안에 떨어진다', () => {
    for (let i = 0; i < 500; i += 1) {
      const d = dropAt(i, 1, MAX_R);
      expect(d).toEqual(dropAt(i, 1, MAX_R));
      expect(radius(d!)).toBeLessThan(MAX_R);
    }
    expect(dropAt(3, 0, MAX_R)).toBeNull();
  });
});

describe('걷기', () => {
  it('벽과 샘을 넘지 않는다', () => {
    expect(radius(keepInside(50, 3))).toBeCloseTo(MAX_R);
    expect(radius(keepInside(0.1, 0.1))).toBeCloseTo(MIN_R);
    expect(radius(keepInside(0, 0))).toBeCloseTo(MIN_R);
  });
  it('샘 건너편을 눌러도 돌아서 도착한다', () => {
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      for (const off of [Math.PI, Math.PI * 0.9, Math.PI * 1.1]) {
        let p = { x: Math.cos(a) * 6, z: Math.sin(a) * 6 };
        const to = { x: Math.cos(a + off) * 6, z: Math.sin(a + off) * 6 };
        let n = 0;
        while (Math.hypot(p.x - to.x, p.z - to.z) > 0.05 && n < 1000) {
          p = stepTo(p, to, 0.025);
          expect(radius(p)).toBeGreaterThanOrEqual(MIN_R - 1e-6);
          n += 1;
        }
        expect(n).toBeLessThan(700);
      }
    }
  });
  it('자동 관람은 한 시간 동안 방 안에 머문다', () => {
    let p = { x: 0, z: 7 };
    for (let t = 0; t < 3600; t += 0.1) {
      const q = tourStep(p, t, 0.1);
      expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.12);
      p = q;
      expect(radius(p)).toBeLessThanOrEqual(MAX_R + 1e-6);
    }
  });
  it('가까운 쪽으로 돈다', () => {
    expect(turnToward(3.1, -3.1, 1)).toBeCloseTo(3.1 + (Math.PI * 2 - 6.2));
  });
});
