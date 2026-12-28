import { describe, expect, it } from 'vitest';
import { FUJI, PARIS } from './shows';
import { BACK, HALL_W, START, hallLength, keepInside, onFloor, placeOf, sizeOf, soughtAt, spotOn, stepTo, tourGoal, tourLength, workInView } from './walk';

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

describe('그림 속 후지산 찾기', () => {
  const sides = FUJI.pieces.length - 1;
  const EYE = 1.6;
  /** 그림 앞에 서서 그림의 한 점(왼쪽 위에서 잰 비율)을 바라본다 */
  const lookAt = (i: number, px: number, py: number, back = 2.2) => {
    const p = placeOf(i, sides);
    const eye = i ? { x: p.x - p.side * back, z: p.z } : { x: 0, z: p.z + back + 0.8 };
    const at = spotOn(i, FUJI.pieces[i].ratio, px, py, sides);
    const [dx, dy, dz] = [at.x - eye.x, at.y - EYE, at.z - eye.z];
    return { ...eye, y: EYE, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  };

  it('아홉 점 모두 후지산을 바라보면 찾고, 그림의 다른 구석에서는 찾지 못한다', () => {
    FUJI.pieces.forEach((p, i) => {
      expect(soughtAt(lookAt(i, p.seek!.x, p.seek!.y), FUJI.pieces)).toBe(i);
      expect(soughtAt(lookAt(i, 0.05, 0.95), FUJI.pieces)).toBe(-1);
    });
  });

  it('왼쪽 벽에서는 그림의 오른쪽이 안쪽, 오른쪽 벽에서는 입구 쪽이다', () => {
    expect(spotOn(1, 1.4, 1, 0.5, sides).z).toBeLessThan(placeOf(1, sides).z);
    expect(spotOn(2, 1.4, 1, 0.5, sides).z).toBeGreaterThan(placeOf(2, sides).z);
    expect(spotOn(0, 1.4, 1, 0.5, sides).x).toBeGreaterThan(0);
  });

  it('멀리서는 찾아지지 않고, 찾을 것이 없는 전시에서는 아무 일도 없다', () => {
    const { seek } = FUJI.pieces[0];
    expect(soughtAt(lookAt(0, seek!.x, seek!.y, 6), FUJI.pieces)).toBe(-1);
    expect(soughtAt(lookAt(1, 0.5, 0.5), PARIS.pieces)).toBe(-1);
  });
});
