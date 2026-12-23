import { describe, expect, it } from 'vitest';
import { CYCLE, SLOT, WORKS, lightAt, workAt } from './cycle';
import { ARC, MAX_R, ROOM_R, angleAt, keepInside, stepTo, tourSpot } from './walk';

describe('모네의 하루 — 방의 시계', () => {
  it('그림은 여섯 점이고 작품 번호가 겹치지 않는다', () => {
    expect(WORKS).toHaveLength(6);
    expect(new Set(WORKS.map(w => w.id)).size).toBe(6);
    for (const w of WORKS) expect(w.title && w.ko && w.year && w.when).toBeTruthy();
  });

  it('빛은 한 점에 머물다가 다음 그림으로 넘어가고 뒤로 가지 않는다', () => {
    let before = -1;
    for (let t = 0; t < CYCLE; t += 0.25) {
      const { sun } = lightAt(t);
      expect(sun).toBeGreaterThanOrEqual(before);
      expect(sun).toBeLessThanOrEqual(6);
      before = sun;
    }
    for (let k = 0; k < 6; k += 1) {
      expect(lightAt(k * SLOT).sun).toBe(k);
      expect(lightAt(k * SLOT + SLOT * 0.5).sun).toBe(k);
      expect(workAt(lightAt(k * SLOT + 1).sun)).toBe(k);
    }
  });

  it('여섯 점을 지나면 밤이 오고, 첫 그림 앞에서 다시 밝아진다', () => {
    expect(lightAt(30).day).toBe(1);
    expect(lightAt(80).day).toBe(0);
    expect(lightAt(85).sun).toBe(6);
    expect(workAt(6)).toBe(0);
    expect(lightAt(CYCLE - 0.001).day).toBeGreaterThan(0.99);
    // 되풀이되는 자리에서 끊기지 않는다
    expect(lightAt(CYCLE).sun).toBe(0);
    expect(lightAt(CYCLE + 5)).toEqual(lightAt(5));
    expect(lightAt(-1).day).toBeCloseTo(lightAt(CYCLE - 1).day);
  });

  it('빛의 색은 0~1 사이이고 그림 사이에서 이어진다', () => {
    for (let t = 0; t < CYCLE; t += 0.5) {
      const a = lightAt(t).tint;
      const b = lightAt(t + 0.05).tint;
      a.forEach((v, i) => {
        expect(v).toBeGreaterThan(0.6);
        expect(v).toBeLessThanOrEqual(1);
        expect(Math.abs(v - b[i])).toBeLessThan(0.02);
      });
    }
  });
});

describe('모네의 하루 — 걷기', () => {
  it('들어서면 정면(−z)에 둘째 그림이 오고, 그림마다 60도씩 차지한다', () => {
    expect(Math.sin(angleAt(1))).toBeCloseTo(-1);
    expect(Math.cos(angleAt(1))).toBeCloseTo(0);
    expect(angleAt(2) - angleAt(1)).toBeCloseTo(ARC);
    expect(angleAt(6) - angleAt(0)).toBeCloseTo(Math.PI * 2);
  });

  it('벽 앞에서 멈추고 방 안에서는 그대로 둔다', () => {
    const far = keepInside(30, 40);
    expect(Math.hypot(far.x, far.z)).toBeCloseTo(MAX_R);
    expect(MAX_R).toBeLessThan(ROOM_R);
    expect(keepInside(1, -2)).toEqual({ x: 1, z: -2 });
    expect(keepInside(0, 0)).toEqual({ x: 0, z: 0 });
  });

  it('누른 자리로 한 걸음씩 가서 닿는다', () => {
    let me = { x: 0, z: 2.6 };
    const to = { x: -3, z: -4 };
    for (let i = 0; i < 400 && Math.hypot(me.x - to.x, me.z - to.z) > 1e-6; i += 1) {
      const next = stepTo(me, to, 0.05);
      expect(Math.hypot(next.x - me.x, next.z - me.z)).toBeLessThanOrEqual(0.05 + 1e-9);
      me = next;
    }
    expect(me).toEqual(to);
  });

  it('자동 관람은 빛 받은 그림의 맞은편에 선다', () => {
    for (let sun = 0; sun <= 6; sun += 0.5) {
      const s = tourSpot(sun);
      const a = angleAt(sun);
      expect(Math.hypot(s.x, s.z)).toBeLessThan(MAX_R);
      // 그림 쪽 방향과 정반대
      expect(s.x * Math.cos(a) + s.z * Math.sin(a)).toBeCloseTo(-Math.hypot(s.x, s.z));
    }
  });
});
