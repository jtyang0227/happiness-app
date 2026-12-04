import { describe, expect, it } from 'vitest';
import { assignHunt, colorDistance, dominantColors, hexToRgb, matchPercent } from '../colorHunt';

describe('colorHunt', () => {
  it('hex·거리·일치율', () => {
    expect(hexToRgb('#B23A30')).toEqual([178, 58, 48]);
    expect(colorDistance([10, 10, 10], [10, 10, 10])).toBe(0);
    expect(matchPercent(0)).toBe(100);
    expect(matchPercent(400)).toBe(0);
  });
  it('대표 색은 두 무리를 나눈다', () => {
    const px = [...Array(50).fill([250, 10, 10]), ...Array(50).fill([10, 10, 250])] as [number, number, number][];
    const cs = dominantColors(px, 2).map((c) => c.join(',')).sort();
    expect(cs).toEqual(['10,10,250', '250,10,10']);
  });
  it('가까운 사진을 색마다 하나씩, 기준 미만은 빈 칸', () => {
    const photos = [
      { id: 1, imageUrl: 'a', memberName: '가', colors: [[180, 60, 50]] as [number, number, number][] },
      { id: 2, imageUrl: 'b', memberName: '나', colors: [[44, 48, 54]] as [number, number, number][] },
    ];
    const slots = assignHunt(['#B23A30', '#2B3036', '#A3B86C'], photos);
    expect(slots[0].photo?.id).toBe(1);
    expect(slots[0].filled).toBe(true);
    expect(slots[1].photo?.id).toBe(2);
    expect(slots[2].filled).toBe(false);
    expect(slots[2].percent).toBeLessThan(80);
  });
});
