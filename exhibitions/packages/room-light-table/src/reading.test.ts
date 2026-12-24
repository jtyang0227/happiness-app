import { SEOUL, kstToUtc } from '@exhibit/sky';
import { describe, expect, it } from 'vitest';
import { BLACK, WHITE, contrast, dayCurve, eventsOf, inkOn, lightColor, nextEvent, readSun, shiftDate, yearOfDays } from './reading';

const DATE = '2026-12-24';

describe('빛의 사건', () => {
  const events = eventsOf(DATE, SEOUL);
  it('하루에 일곱 가지가 차례로 온다', () => {
    expect(events.map((e) => e.key)).toEqual(['dawn', 'sunrise', 'morningGoldenEnd', 'noon', 'eveningGoldenStart', 'sunset', 'dusk']);
  });
  it('다음 사건까지 남은 시간은 하루 내내 0보다 크고, 자정을 넘으면 내일 새벽을 기다린다', () => {
    const tomorrow = eventsOf(shiftDate(DATE, 1), SEOUL);
    for (let s = 0; s < 86400; s += 300) expect(nextEvent(events, tomorrow, s)!.seconds).toBeGreaterThan(0);
    const late = nextEvent(events, tomorrow, 23 * 3600)!;
    expect(late.event.key).toBe('dawn');
    expect(late.seconds).toBeGreaterThan(3600);
  });
});

describe('읽는 값', () => {
  it('한밤에는 그림자가 없고 한낮에는 있다', () => {
    expect(readSun(kstToUtc(DATE, 0), SEOUL).shadow).toBeNull();
    expect(readSun(kstToUtc(DATE, 750), SEOUL).shadow).toBeGreaterThan(1);
  });
  it('하루 곡선은 96칸이고 가장 높은 칸은 한낮 언저리다', () => {
    const curve = dayCurve(DATE, SEOUL);
    expect(curve).toHaveLength(96);
    expect(Math.abs(curve.indexOf(Math.max(...curve)) * 15 - 12.5 * 60)).toBeLessThanOrEqual(30);
  });
  it('한 해의 날수와 오늘 자리가 맞다(윤년 포함)', () => {
    expect(yearOfDays('2026-01-01', SEOUL)).toMatchObject({ today: 0 });
    expect(yearOfDays('2026-12-31', SEOUL).today).toBe(364);
    expect(yearOfDays('2028-12-31', SEOUL).hours).toHaveLength(366);
  });
});

describe('빛의 색', () => {
  it('어느 높이에서도 글자 대비가 4.5:1을 넘는다', () => {
    for (let alt = -90; alt <= 90; alt += 0.25) {
      const rgb = lightColor(alt);
      expect(contrast(rgb, inkOn(rgb) === 'black' ? BLACK : WHITE), `해 높이 ${alt}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
