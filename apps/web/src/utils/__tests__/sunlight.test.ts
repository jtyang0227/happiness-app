import { describe, expect, it } from 'vitest';
import { compass, hhmm, latLngOf, lightChips, lightPhase, shadowRatio, splitWallClock, sunDay } from '../sunlight';

describe('sunDay', () => {
  it('서울 동지 해 뜸 07:43·해 짐 17:17 근처(±4분)', () => {
    const d = sunDay('2026-12-21', 37.57, 126.98);
    expect(Math.abs((d.sunrise ?? 0) - (7 * 60 + 43))).toBeLessThanOrEqual(4);
    expect(Math.abs((d.sunset ?? 0) - (17 * 60 + 17))).toBeLessThanOrEqual(4);
    expect(d.dawn! < d.sunrise! && d.sunrise! < d.morningGoldenEnd! && d.eveningGoldenStart! < d.sunset!).toBe(true);
  });
  it('서울 하지 해 뜸 05:11 근처', () => {
    const d = sunDay('2026-06-21', 37.57, 126.98);
    expect(Math.abs((d.sunrise ?? 0) - (5 * 60 + 11))).toBeLessThanOrEqual(4);
  });
});

describe('도우미', () => {
  it('장소 글자로 좌표', () => {
    expect(latLngOf('강릉 경포대')?.region).toBe('강원');
    expect(latLngOf('어딘가')).toBeNull();
  });
  it('시각·방향·그림자·단계', () => {
    expect(hhmm(452)).toBe('07:32');
    expect(compass(117)).toBe('동남동');
    expect(shadowRatio(-1)).toBeNull();
    expect(shadowRatio(45)).toBeCloseTo(1, 5);
    expect(lightPhase(3, true).key).toBe('golden');
    expect(lightPhase(-3, false).title).toBe('푸른 시간 · 해 진 뒤');
    expect(lightPhase(60, true).key).toBe('harsh');
    expect(splitWallClock('2027-01-10T06:30:00')).toEqual({ dateKey: '2027-01-10', minutes: 390 });
  });
  it('칩: 30분 간격 + 해 뜸을 끼우고 10분 안의 정시 칩은 뺀다', () => {
    const day = { sunrise: 455, sunset: 1050, morningGoldenEnd: 500, eveningGoldenStart: 1005, dawn: 425, dusk: 1080, noon: 750 };
    const chips = lightChips(390, 540, day);
    expect(chips.map((c) => c.label)).toEqual(['06:30', '07:00', '07:35', '08:00', '08:20', '08:30', '09:00']);
    expect(chips.find((c) => c.event === '해 뜸')?.minutes).toBe(455);
  });
});
