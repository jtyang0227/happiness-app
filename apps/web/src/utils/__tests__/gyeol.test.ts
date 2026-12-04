import { describe, expect, it } from 'vitest';
import { authorGyeol, gyeolOutliers, gyeolShares, representativePhoto } from '../gyeol';

const ph = (id: number, colorMood: string | null, likesCount = 0) => ({ id, colorMood, likesCount });

describe('gyeol', () => {
  it('비율은 결 없는 사진을 빼고 많은 순', () => {
    const s = gyeolShares([ph(1, 'MUTED'), ph(2, 'MUTED'), ph(3, 'WARM'), ph(4, null)]);
    expect(s.map((x) => x.mood)).toEqual(['MUTED', 'WARM']);
    expect(s[0].share).toBeCloseTo(2 / 3);
  });

  it('대표 사진은 좋아요 많은 것, 같으면 앞쪽', () => {
    expect(representativePhoto([ph(1, 'WARM', 1), ph(2, 'WARM', 5), ph(3, 'COOL', 9)], 'WARM')?.id).toBe(2);
    expect(representativePhoto([ph(1, 'WARM'), ph(2, 'WARM')], 'WARM')?.id).toBe(1);
  });

  it('작가의 결 — 5장 미만은 숨김, 상위 3개, 10% 미만은 뺀다', () => {
    expect(authorGyeol([ph(1, 'WARM'), ph(2, 'WARM'), ph(3, 'WARM'), ph(4, 'WARM')])).toEqual([]);
    const list = [
      ...Array.from({ length: 6 }, (_, i) => ph(i, 'MUTED')),
      ...Array.from({ length: 3 }, (_, i) => ph(10 + i, 'NATURAL')),
      ...Array.from({ length: 2 }, (_, i) => ph(20 + i, 'WARM')),
      ph(30, 'COOL'), ph(31, 'COOL'),
      ph(40, 'DRAMATIC'), // 1/15 < 10%
    ];
    const g = authorGyeol(list);
    expect(g.map((x) => x.mood)).toEqual(['MUTED', 'NATURAL', 'WARM']);
    expect(g[0].photo?.id).toBe(0);
  });

  it('튀는 사진 — 같은 가족은 튀지 않고, 고르게 섞이면 표시 없음', () => {
    // 차분함·단색은 같은 무채색 가족
    expect([...gyeolOutliers([ph(1, 'MUTED'), ph(2, 'MONOCHROME'), ph(3, 'MUTED'), ph(4, 'WARM')])]).toEqual([4]);
    expect(gyeolOutliers([ph(1, 'MUTED'), ph(2, 'WARM'), ph(3, 'COOL'), ph(4, 'NATURAL')]).size).toBe(0);
    expect(gyeolOutliers([ph(1, 'MUTED'), ph(2, 'MUTED'), ph(3, 'WARM')]).size).toBe(0); // 3장은 판단 안 함
  });
});
