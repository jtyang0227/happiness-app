import { describe, expect, it } from 'vitest';
import { FUJI, PARIS } from './shows';
import { BACK, HALL_W, START, hallLength, keepInside, onFloor, placeOf, sizeOf, stepTo, tourGoal, tourLength, workInView } from './walk';

describe('긴 전시실 — 전시 목록', () => {
  it.each([FUJI, PARIS])('$folder: 아홉 점이고 작품 번호가 겹치지 않는다', (show) => {
    expect(show.pieces).toHaveLength(9);
    expect(new Set(show.pieces.map(p => p.id)).size).toBe(9);
    for (const p of show.pieces) {
      expect(p.title && p.ko && p.year && p.artist && p.artistKo).toBeTruthy();
      expect(p.ratio).toBeGreaterThan(0.5);
      expect(p.ratio).toBeLessThan(1.6);
    }
  });
});

describe('긴 전시실 — 그림 자리와 걷기', () => {
  const sides = 8;
  const long = hallLength(sides);

  it('벽 그림은 왼쪽·오른쪽에 번갈아 걸리고 안쪽으로 갈수록 멀어진다', () => {
    let before = 0;
    for (let i = 1; i <= sides; i += 1) {
      const p = placeOf(i, sides);
      expect(p.side).toBe(i % 2 ? -1 : 1);
      expect(Math.abs(p.x)).toBeCloseTo(HALL_W / 2);
      expect(p.z).toBeLessThan(before);
      expect(p.z).toBeGreaterThan(-long + 2);
      before = p.z;
    }
    expect(placeOf(0, sides)).toEqual({ x: 0, z: -long, side: 0 });
  });

  it('그림은 벽에 걸릴 크기 안에 들어간다', () => {
    for (const ratio of [0.659, 1, 1.492]) {
      const { w, h } = sizeOf(1, ratio);
      expect(w).toBeLessThanOrEqual(2.0001);
      expect(h).toBeLessThanOrEqual(1.7001);
      expect(w / h).toBeCloseTo(ratio);
    }
    expect(sizeOf(0, 1.46).w).toBeCloseTo(4.2);
  });

  it('벽을 뚫고 나가지 않는다', () => {
    expect(keepInside(9, 0, sides).x).toBeLessThan(HALL_W / 2 - 0.8);
    expect(keepInside(-9, 0, sides).x).toBeGreaterThan(-HALL_W / 2 + 0.8);
    expect(keepInside(0, 99, sides).z).toBeLessThan(BACK);
    expect(keepInside(0, -99, sides).z).toBeGreaterThan(-long + 2);
    expect(onFloor(0, -5, sides)).toBe(true);
    expect(onFloor(HALL_W, -5, sides)).toBe(false);
    expect(onFloor(0, -long - 1, sides)).toBe(false);
  });

  it('한 걸음은 정한 길이를 넘지 않고 목표에 닿는다', () => {
    let me = START;
    const to = { x: 1, z: -10 };
    for (let n = 0; n < 400; n += 1) {
      const next = stepTo(me, to, 0.05, sides);
      expect(Math.hypot(next.x - me.x, next.z - me.z)).toBeLessThanOrEqual(0.0501);
      me = next;
    }
    expect(me).toEqual(to);
  });

  it('자동 관람은 그림을 차례로 보고 입구로 돌아와 되풀이한다', () => {
    const seen: number[] = [];
    for (let t = 0; t < tourLength(sides); t += 1) {
      const g = tourGoal(t, sides);
      const inside = keepInside(g.spot.x, g.spot.z, sides);
      expect(inside.x).toBeCloseTo(g.spot.x);
      expect(inside.z).toBeCloseTo(g.spot.z);
      if (seen[seen.length - 1] !== g.work) seen.push(g.work);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0, -1]);
    expect(tourGoal(tourLength(sides) + 1, sides)).toEqual(tourGoal(1, sides));
  });

  it('자동 관람으로 선 자리에서는 그 그림이 눈앞의 그림이다', () => {
    for (let work = 0; work <= sides; work += 1) {
      const g = tourGoal(work ? (work - 1) * 10 + 5 : sides * 10 + 5, sides);
      const yaw = Math.atan2(-(g.look.x - g.spot.x), -(g.look.z - g.spot.z));
      expect(workInView(g.spot.x, g.spot.z, yaw, sides)).toBe(work);
    }
    expect(workInView(START.x, START.z, Math.PI, sides)).toBe(-1);
  });
});
