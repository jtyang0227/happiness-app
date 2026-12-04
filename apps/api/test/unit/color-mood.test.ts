import { describe, expect, it } from 'vitest';
import { analyzeColors, pickMood } from '../../src/photo/color-analysis.js';

/** w×h RGBA, fill(x,y) → [r,g,b] */
function img(w: number, h: number, fill: (x: number, y: number) => number[]) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fill(x, y); const o = (y * w + x) * 4;
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  return d;
}
const SKY = [90, 140, 200], SKIN = [205, 150, 120], NIGHT = [10, 10, 14], LAMP = [200, 140, 90];

describe('사진 결(colorMood) — 면적 × 가운데 가중', () => {
  it('하늘이 더 넓어도 가운데 인물이 따뜻하면 따뜻함', () => {
    // 가운데 원(면적 약 35%)만 피부색, 나머지는 하늘 — 대표색(가장 많은 색)은 하늘
    const d = img(100, 100, (x, y) => ((x - 50) ** 2 + (y - 50) ** 2 < 33 ** 2 ? SKIN : SKY));
    const r = analyzeColors(d, 100, 100);
    expect(r.dominantColor).toBe('#5588CC'); // 대표색은 예전처럼 하늘
    expect(r.colorMood).toBe('WARM');
  });

  it('하늘만 있는 사진은 그대로 시원함', () => {
    expect(analyzeColors(img(50, 50, () => SKY), 50, 50).colorMood).toBe('COOL');
  });

  it('불빛이 30% 넘는 야경은 극적임 대신 색 쪽(따뜻함)', () => {
    const d = img(100, 100, (_x, y) => (y >= 60 ? LAMP : NIGHT));
    expect(analyzeColors(d, 100, 100).colorMood).toBe('WARM');
  });

  it('거의 어두운 사진은 극적임', () => {
    const d = img(100, 100, (_x, y) => (y >= 92 ? LAMP : NIGHT));
    expect(analyzeColors(d, 100, 100).colorMood).toBe('DRAMATIC');
  });

  it('회색 한 장은 단색', () => {
    expect(analyzeColors(img(20, 20, () => [128, 128, 128]), 20, 20).colorMood).toBe('MONOCHROME');
  });

  it('pickMood — 빈 값은 null, 톤만 있으면 톤', () => {
    expect(pickMood(new Map())).toBeNull();
    expect(pickMood(new Map([['CLEAN', 5]]))).toBe('CLEAN');
    expect(pickMood(new Map([['CLEAN', 6], ['MUTED', 4]]))).toBe('MUTED');
    expect(pickMood(new Map([['CLEAN', 8], ['MUTED', 2]]))).toBe('CLEAN');
  });
});
