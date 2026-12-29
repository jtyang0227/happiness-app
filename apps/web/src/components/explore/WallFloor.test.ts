import { describe, expect, it } from 'vitest';
import { floorStrip } from './WallFloor';

describe('바닥에 비친 벽', () => {
  it('벽을 가득 채운 사진에서 벽 맨 아래만큼만 떼어 온다', () => {
    // 가로가 남는 사진: 좌우를 잘라 채우고, 맨 아래 68px
    const [x, y, w, h] = floorStrip(2048, 1152, 1000, 1000, 68);
    expect(x).toBeCloseTo((2048 - 1152) / 2);
    expect(w).toBeCloseTo(1152);
    expect(y + h).toBeCloseTo(1152);
    expect(h).toBeCloseTo(68 * 1.152);
  });

  it('세로가 남는 사진은 벽에 보이는 자리의 아래에서 떼어 온다', () => {
    const [x, y, w, h] = floorStrip(1000, 2000, 1000, 1000, 100);
    expect([x, y, w, h]).toEqual([0, 1400, 1000, 100]);
  });

  it('벽보다 높은 줄이라도 벽 안에서만 떼어 온다', () => {
    const [, y, , h] = floorStrip(800, 400, 800, 400, 900);
    expect([y, h]).toEqual([0, 400]);
  });
});
