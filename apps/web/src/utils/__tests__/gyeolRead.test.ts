import { describe, expect, it } from 'vitest';
import { classifyMood, moodCounts, moodOfPixels, phaseMood, uploadGyeolLine, withIeyo, withRo } from '../gyeolRead';

/** w×h 한 가지 색, 가운데 칸만 다른 색 */
function img(w: number, h: number, base: number[], center?: number[]) {
  const d: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = center && Math.abs(x - (w - 1) / 2) <= 1 && Math.abs(y - (h - 1) / 2) <= 1 ? center : base;
    d.push(c[0], c[1], c[2], 255);
  }
  return d;
}

describe('gyeolRead', () => {
  it('서버와 같은 분류 기준', () => {
    expect(classifyMood(10, 10, 10)).toBe('DRAMATIC');
    expect(classifyMood(250, 250, 250)).toBe('CLEAN');
    expect(classifyMood(200, 90, 60)).toBe('WARM');
    expect(classifyMood(60, 120, 200)).toBe('COOL');
    expect(classifyMood(128, 120, 118)).toBe('MONOCHROME');
  });

  it('픽셀 결 — 색이 30% 이상이면 톤(극적임)보다 색을 고른다', () => {
    expect(moodOfPixels(img(4, 4, [60, 120, 200]), 4, 4)).toBe('COOL');
    // 3×3 중 가운데 가중이 큰 따뜻한 색이 어두운 바탕을 이긴다
    expect(moodOfPixels(img(5, 5, [5, 5, 5], [200, 90, 60]), 5, 5)).toBe('WARM');
    expect(moodOfPixels([0, 0, 0, 0], 1, 1)).toBeNull();
  });

  it('빛 단계마다 결', () => {
    expect(phaseMood('golden')).toBe('WARM');
    expect(phaseMood('blue')).toBe('SERENE');
    expect(phaseMood('없음')).toBeNull();
  });

  it('조사', () => {
    expect(withRo('평온함')).toBe('평온함으로');
    expect(withRo('에너지')).toBe('에너지로');
    expect(withIeyo('시원함')).toBe('시원함이에요');
    expect(withIeyo('에너지')).toBe('에너지예요');
  });

  it('업로드 한 줄', () => {
    expect(uploadGyeolLine(['SERENE'])).toBe('평온함으로 읽었어요');
    expect(uploadGyeolLine(['COOL', 'COOL', 'WARM'])).toBe('2장이 시원함이에요');
    expect(uploadGyeolLine(['ENERGETIC', 'ENERGETIC'])).toBe('모두 에너지예요');
    expect(uploadGyeolLine(['COOL', 'WARM'])).toBeNull();
    expect(uploadGyeolLine([null])).toBeNull();
    expect(moodCounts(['A', null, 'B', 'B']).map((x) => x.mood)).toEqual(['B', 'A']);
  });
});
