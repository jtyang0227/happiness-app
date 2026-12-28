import { describe, expect, it } from 'vitest';
import { CELLS, DAY_MS, FIELD, TONES, daylightAt, leadingTone, loudness, restField, restHeight, sandAt, strokeBetween, sweepAcross } from './dune';

describe('쉬는 언덕', () => {
  it('앞비탈은 가파르고 뒷비탈은 완만하다', () => {
    const slope = (x: number, z: number) => (restHeight(x, z - 0.05) - restHeight(x, z + 0.05)) / 0.1;
    const front = slope(-0.2, 1.2), back = slope(-0.2, -2.5);
    expect(front).toBeGreaterThan(0.5);
    expect(front).toBeLessThan(0.66);
    expect(back).toBeLessThan(0);
    expect(-back).toBeLessThan(front);
  });
  it('두 자리로 나눈 높이를 더하면 원래 높이다', () => {
    const field = restField();
    expect(field).toHaveLength(CELLS * CELLS * 4);
    for (const [i, j] of [[0, 0], [250, 300], [511, 511]] as const) {
      const k = (j * CELLS + i) * 4;
      const h = restHeight(((i + 0.5) / CELLS - 0.5) * FIELD, ((j + 0.5) / CELLS - 0.5) * FIELD);
      expect(field[k]! + field[k + 1]!).toBeCloseTo(h, 5);
      expect(field[k + 1]!).toBeLessThan(0.125);
    }
  });
  it('셰이더가 건너뛰는 높이보다 낮다', () => {
    const field = restField();
    let top = 0;
    for (let k = 0; k < field.length; k += 4) top = Math.max(top, field[k]! + field[k + 1]!);
    expect(top).toBeLessThan(2.3);
  });
});

describe('손짓', () => {
  it('비탈을 짚으면 그 자리의 모래를, 벽을 짚으면 아무것도 돌려주지 않는다', () => {
    for (const aspect of [16 / 9, 0.5]) {
      const spot = sandAt(0, -0.3, aspect)!;
      expect(Math.abs(spot.x)).toBeLessThan(1.5);
      expect(spot.z).toBeGreaterThan(-0.5);
      expect(sandAt(0, 0.9, aspect)).toBeNull();
    }
  });
  it('빠르게 쓸어도 자국이 끊기지 않는다', () => {
    const strokes = strokeBetween({ x: 0, z: 0 }, { x: 1.2, z: 0.5 });
    expect(strokes.at(-1)).toMatchObject({ x: 1.2, z: 0.5 });
    for (let i = 1; i < strokes.length; i++) expect(Math.hypot(strokes[i]!.x - strokes[i - 1]!.x, strokes[i]!.z - strokes[i - 1]!.z)).toBeLessThanOrEqual(0.1001);
  });
  it('언덕 너머로 건너뛴 움직임은 쓸지 않는다', () => {
    expect(strokeBetween({ x: 0, z: 1 }, { x: 0, z: -3 })).toHaveLength(0);
  });
  it('단추로 쓰는 자리는 언제나 모래밭 안이다', () => {
    for (const at of [0, 0.5, 1]) for (const s of sweepAcross(at)) expect(Math.hypot(s.x, s.z)).toBeLessThan(5);
  });
});

describe('소리', () => {
  it('음은 실제 모래언덕이 우는 70~105Hz 안에 있고 왼쪽이 낮다', () => {
    for (const hz of TONES) { expect(hz).toBeGreaterThanOrEqual(70); expect(hz).toBeLessThanOrEqual(105); }
    expect([...TONES]).toEqual([...TONES].sort((a, b) => a - b));
  });
  it('흐르지 않으면 소리도 없고, 많이 흐를수록 크지만 넘치지 않는다', () => {
    expect(loudness(0)).toBe(0);
    expect(loudness(0.02)).toBeLessThan(loudness(0.05));
    expect(loudness(1)).toBe(0.5);
  });
  it('가장 많이 흐르는 구역의 음을 고른다', () => {
    expect(leadingTone([0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(leadingTone([0, 0.02, 0, 0.05, 0, 0.01, 0, 0])).toBe(TONES[3]);
  });
});

describe('빛', () => {
  it('같은 시각이면 같은 빛이고, 바퀴가 바뀔 때 어둡다', () => {
    expect(daylightAt(DAY_MS * 7 + 50_000)).toEqual(daylightAt(DAY_MS * 3 + 50_000));
    expect(daylightAt(0).strength).toBeCloseTo(0.06);
    expect(daylightAt(DAY_MS - 1).strength).toBeCloseTo(0.06);
    expect(daylightAt(DAY_MS / 2)).toMatchObject({ strength: 1 });
    expect(daylightAt(DAY_MS / 2).lean).toBeCloseTo(0);
  });
});
