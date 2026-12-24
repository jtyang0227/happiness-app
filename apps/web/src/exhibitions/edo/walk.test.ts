import { describe, expect, it } from 'vitest';
import { CYCLE, HALF, KEEP, SEASONS, SLOT, WORKS, keepInside, onFloor, printSpot, seasonAt, stepTo, tourSpot, wallYaw } from './walk';

describe('에도의 사계 — 걷기와 계절 시간표', () => {
  it('벽마다 세 점씩, 계절 순서로 걸려 있다', () => {
    expect(WORKS).toHaveLength(12);
    WORKS.forEach((w, i) => expect(w.season).toBe(SEASONS[Math.floor(i / 3)]));
    expect(new Set(WORKS.map((w) => w.id)).size).toBe(12);
  });

  it('그림은 제 벽에, 안쪽에서 볼 때 왼쪽부터 걸린다', () => {
    // 봄 벽은 들어서서 앞(−z), 왼쪽이 −x
    expect(printSpot(0).z).toBeCloseTo(-HALF);
    expect(printSpot(0).x).toBeLessThan(printSpot(2).x);
    // 여름 벽은 오른쪽(+x), 왼쪽이 −z
    expect(printSpot(3).x).toBeCloseTo(HALF);
    expect(printSpot(3).z).toBeLessThan(printSpot(5).z);
    // 가을 벽은 뒤(+z), 겨울 벽은 왼쪽(−x)
    expect(printSpot(7).z).toBeCloseTo(HALF);
    expect(printSpot(10).x).toBeCloseTo(-HALF);
    expect(wallYaw(2)).toBeCloseTo(-Math.PI);
  });

  it('방 밖으로 나가지 않는다', () => {
    expect(keepInside(1, -2)).toEqual({ x: 1, z: -2 });
    expect(keepInside(30, -40)).toEqual({ x: HALF - KEEP, z: -(HALF - KEEP) });
    expect(onFloor(5.5, -5.5)).toBe(true);
    expect(onFloor(6.5, 0)).toBe(false);
  });

  it('한 걸음은 정한 길이를 넘지 않고 목표에 닿는다', () => {
    let me = { x: 0, z: 3 };
    const to = { x: -4, z: -4 };
    for (let n = 0; n < 300; n += 1) {
      const next = stepTo(me, to, 0.05);
      expect(Math.hypot(next.x - me.x, next.z - me.z)).toBeLessThanOrEqual(0.0501);
      me = next;
    }
    expect(me).toEqual(to);
  });

  it('봄·여름·가을·겨울을 차례로 지나고, 넘어갈 때 두 벽의 빛이 겹친다', () => {
    const seen: string[] = [];
    for (let t = 0; t < CYCLE; t += 1) {
      const s = seasonAt(t);
      expect(s.lit.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
      if (seen[seen.length - 1] !== s.name) seen.push(s.name);
    }
    expect(seen).toEqual(['봄', '여름', '가을', '겨울']);
    expect(seasonAt(10).lit).toEqual([1, 0, 0, 0]);
    const turn = seasonAt(SLOT - 1.5);
    expect(turn.lit[0]).toBeCloseTo(0.5);
    expect(turn.lit[1]).toBeCloseTo(0.5);
    expect(seasonAt(CYCLE + 30).name).toBe('여름');
  });

  it('자동 관람은 지금 계절의 벽을 바라보며 방 안에 선다', () => {
    for (let t = 0; t < CYCLE; t += 2) {
      const p = tourSpot(t);
      expect(keepInside(p.x, p.z)).toEqual({ x: p.x, z: p.z });
      const s = seasonAt(t);
      expect(Math.abs(p.yaw - wallYaw(s.wall))).toBeLessThan(0.3);
    }
  });
});
