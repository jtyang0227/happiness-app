import { describe, expect, it } from 'vitest';
import { regionOf } from '../outingRegion';

describe('regionOf', () => {
  it('도시·명소 이름으로 시·도를 찾는다', () => {
    expect(regionOf('강릉 안목해변')?.key).toBe('강원');
    expect(regionOf('서울 성수동 골목')?.key).toBe('서울');
    expect(regionOf('부산광역시 사하구 감천동')?.key).toBe('부산');
    expect(regionOf('제주 협재해수욕장')?.key).toBe('제주');
    expect(regionOf('전라북도 전주시 한옥마을')?.key).toBe('전북');
  });
  it('가장 앞에 나온 낱말을 따른다', () => {
    expect(regionOf('경주 대릉원 (부산에서 출발)')?.key).toBe('경북');
  });
  it('못 찾으면 null', () => {
    expect(regionOf('우리 동네 공원')).toBeNull();
    expect(regionOf('')).toBeNull();
    expect(regionOf(null)).toBeNull();
  });
});
