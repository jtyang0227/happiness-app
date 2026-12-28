import { describe, expect, it } from 'vitest';
import { WORKS, follow, lightAt, workAt, wrap } from './cycle';
import { ARC, CALM_R, HALF, MAX_R, ROOM_R, TOUR, angleAt, keepInside, stepTo, sunAt, tourFrom, tourSpot, tourSun } from './walk';

describe('모네의 하루 — 시각과 빛', () => {
  it('그림은 여섯 점이고 작품 번호가 겹치지 않는다', () => {
    expect(WORKS).toHaveLength(6);
    expect(new Set(WORKS.map(w => w.id)).size).toBe(6);
    for (const w of WORKS) expect(w.title && w.ko && w.year && w.when).toBeTruthy();
  });

  it('그림 앞은 모두 낮이고, 마지막 그림과 첫 그림 사이에 밤이 온다', () => {
    for (let i = 0; i < 6; i += 1) {
      expect(lightAt(i).day).toBe(1);
      expect(workAt(i + 0.2)).toBe(i);
    }
    expect(lightAt(5.5).day).toBe(0);
    expect(lightAt(5.5).high).toBeLessThan(0);
    expect(lightAt(2).high).toBeGreaterThan(lightAt(0).high);
    expect(lightAt(2).high).toBeGreaterThan(lightAt(5).high);
  });

  it('한 바퀴를 돌아도 빛과 색이 끊기지 않는다', () => {
    const numbers = (u: number) => {
      const l = lightAt(u);
      return [l.day, l.high / 60, l.mist, l.bloom, ...l.zenith, ...l.horizon, ...l.glow, ...l.leaf];
    };
    for (let u = 0; u < 6; u += 0.01) {
      const next = numbers(u + 0.01);
      numbers(u).forEach((v, i) => expect(Math.abs(v - next[i])).toBeLessThan(0.05));
    }
    expect(lightAt(6)).toEqual(lightAt(0));
    expect(lightAt(-0.5)).toEqual(lightAt(5.5));
  });

  it('해는 가까운 쪽으로 돌아 따라오고 튀지 않는다', () => {
    // 되돌아 걸으면 저녁이 다시 낮이 된다
    expect(follow(4, 3.8, 0.1)).toBeLessThan(4);
    // 첫 그림에서 뒤로 가면 밤을 지난다
    expect(follow(0.1, 5.8, 0.1)).toBeLessThan(0.1);
    let sun = 0;
    for (let i = 0; i < 400; i += 1) {
      const next = follow(sun, 2.8, 1 / 60);
      expect(Math.abs(next - sun)).toBeLessThan(0.02);
      sun = next;
    }
    expect(sun).toBeCloseTo(2.8, 1);
  });
});

describe('모네의 하루 — 걷기', () => {
  it('들어서면 정면(−z)에 첫 그림이 오고, 그림 사이에 정원이 보일 틈이 있다', () => {
    expect(Math.sin(angleAt(0))).toBeCloseTo(-1);
    expect(angleAt(6) - angleAt(0)).toBeCloseTo(Math.PI * 2);
    expect(HALF * 2).toBeLessThan(ARC * 0.8);
  });

  it('선 자리가 시각을 정하고, 연못 한가운데에서는 바꾸지 않는다', () => {
    for (let i = 0; i < 6; i += 0.5) {
      const a = angleAt(i);
      expect(sunAt(Math.cos(a) * 4, Math.sin(a) * 4)).toBeCloseTo(wrap(i));
    }
    expect(sunAt(CALM_R * 0.5, 0)).toBeNull();
  });

  it('그림 앞에서 멈추고 연못 안에서는 그대로 둔다', () => {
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

  it('자동 관람은 그림마다 서며 하루를 한 바퀴 돌고, 어느 시각에서든 이어 걷는다', () => {
    let before = 0;
    for (let t = 0; t < TOUR; t += 0.1) {
      const u = tourSun(t);
      expect(u).toBeGreaterThanOrEqual(before);
      expect(u - before).toBeLessThan(0.03);
      before = u;
    }
    for (let i = 0; i < 6; i += 1) expect(tourSun(i * 12 + 3)).toBe(i);
    expect(tourSun(TOUR)).toBe(0);
    for (let u = 0; u < 6; u += 0.13) expect(Math.abs(tourSun(tourFrom(u)) - u)).toBeLessThan(0.2);
    // 도는 길은 시각이 바뀌는 자리 안에 있다
    const s = tourSpot(3);
    expect(Math.hypot(s.x, s.z)).toBeGreaterThan(CALM_R);
  });
});
