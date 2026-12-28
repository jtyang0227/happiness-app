import { describe, expect, it } from 'vitest';
import { BACK, BLOCKS, CYCLE, SIDE, fallAt, height, keepInside, onFloor, shore, stepTo, tourSpot } from './walk';

describe('내려오는 지구 — 걷기와 시간표', () => {
  it('물에 들어가거나 땅 끝을 넘지 않는다', () => {
    for (let x = -20; x <= 20; x += 1.3) {
      for (let z = -20; z <= 30; z += 1.7) {
        const p = keepInside(x, z);
        expect(onFloor(p.x, p.z) || Math.abs(p.z - shore(p.x) - 0.5) < 1e-6).toBe(true);
        expect(height(p.x, p.z)).toBeGreaterThan(0);
      }
    }
    expect(Math.abs(keepInside(300, 5).x)).toBeLessThanOrEqual(SIDE);
    expect(keepInside(0, 300).z).toBeLessThanOrEqual(BACK);
  });

  it('나무와 긴 의자를 뚫고 지나가지 않는다', () => {
    BLOCKS.forEach((b) => {
      let me = keepInside(b.x + 0.05, b.z + 2);
      for (let n = 0; n < 200; n += 1) {
        me = stepTo(me, { x: b.x + 0.05, z: b.z - 2 }, 0.03);
        expect(Math.hypot(me.x - b.x, me.z - b.z)).toBeGreaterThanOrEqual(b.r - 1e-6);
      }
    });
  });

  it('나타나고, 내려오고, 머리 위를 덮고, 부딪히고, 빛으로 덮인 뒤 처음으로 돌아온다', () => {
    const seen: string[] = [];
    for (let t = 0; t < CYCLE; t += 0.5) {
      const { name } = fallAt(t);
      if (seen[seen.length - 1] !== name) seen.push(name);
    }
    expect(seen).toEqual(['나타남', '내려옴', '머리 위', '충돌', '빛']);
    expect(fallAt(12).size).toBeCloseTo(fallAt(12 + CYCLE).size);
  });

  it('지구는 갈수록 커지고, 빛은 번쩍이지 않고 천천히 덮인다', () => {
    for (let t = 0.1; t < 56; t += 0.1) expect(fallAt(t).size).toBeGreaterThanOrEqual(fallAt(t - 0.1).size - 1e-9);
    for (let t = 0; t < CYCLE; t += 0.1) {
      const now = fallAt(t);
      const next = fallAt(t + 0.1);
      (['lift', 'rain', 'rocks', 'heat', 'front', 'crack', 'white'] as const).forEach((k) => {
        expect(now[k]).toBeGreaterThanOrEqual(0);
        expect(now[k]).toBeLessThanOrEqual(1);
      });
      expect(Math.abs(next.white - now.white)).toBeLessThan(0.04);
      // 하늘이 처음으로 바뀌는 순간은 흰빛에 가려 보이지 않는다
      if (Math.abs(next.size - now.size) > 0.05) expect(Math.min(now.white, next.white)).toBeGreaterThan(0.99);
    }
  });

  it('자동 관람은 마른 땅 위에서 돌고 제자리로 돌아온다', () => {
    for (let t = 0; t <= CYCLE; t += 1) {
      const p = tourSpot(t);
      const k = keepInside(p.x, p.z);
      expect(Math.hypot(k.x - p.x, k.z - p.z)).toBeLessThan(1e-6);
    }
    expect(tourSpot(0).x).toBeCloseTo(tourSpot(CYCLE).x);
  });

  it('산과 도시는 멀 때는 없다가 머리 위에 오기 전에 다 드러난다', () => {
    expect(fallAt(10).near).toBe(0);
    expect(fallAt(26).near).toBeLessThan(0.05);
    expect(fallAt(46).near).toBe(1);
    expect(fallAt(80).near).toBe(1);
  });
});
