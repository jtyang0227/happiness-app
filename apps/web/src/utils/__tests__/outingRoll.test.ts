import { describe, expect, it } from 'vitest';
import { daysUntil, dDayLabel, nextOuting, rollStep, paperSummary } from '../outingRoll';

const g = (id: number, status: string, start: string) => ({ id, status, startDateTime: start });

describe('outingRoll', () => {
  it('daysUntil / dDayLabel', () => {
    expect(daysUntil('2026-12-06T07:00:00', '2026-12-03')).toBe(3);
    expect(daysUntil('2027-01-01T07:00:00', '2026-12-31')).toBe(1);
    expect(dDayLabel(0)).toBe('D-DAY');
    expect(dDayLabel(2)).toBe('D-2');
  });

  it('nextOuting은 지난 일정·끝난 모임을 빼고 가장 빠른 것', () => {
    const list = [
      g(1, 'SCHEDULED', '2026-12-10T07:00:00'),
      g(2, 'RECRUITING', '2026-12-05T07:00:00'),
      g(3, 'ENDED', '2026-12-04T07:00:00'),
      g(4, 'SCHEDULED', '2026-12-01T07:00:00'),
    ];
    expect(nextOuting(list, '2026-12-03')?.id).toBe(2);
    expect(nextOuting([g(5, 'ONGOING', '2026-11-30T07:00:00'), ...list], '2026-12-03')?.id).toBe(5);
    expect(nextOuting([g(3, 'ENDED', '2026-12-04T07:00:00')], '2026-12-03')).toBeNull();
  });

  it('rollStep', () => {
    expect(rollStep(g(1, 'RECRUITING', '2026-12-06T07:00:00'), false, {}, '2026-12-03')).toBe(0);
    expect(rollStep(g(1, 'RECRUITING', '2026-12-06T07:00:00'), true, {}, '2026-12-03')).toBe(1);
    expect(rollStep(g(1, 'SCHEDULED', '2026-12-03T07:00:00'), true, {}, '2026-12-03')).toBe(2);
    expect(rollStep(g(1, 'ONGOING', '2026-12-03T07:00:00'), true, {}, '2026-12-03')).toBe(3);
    expect(rollStep(g(1, 'ENDED', '2026-12-03T07:00:00'), true, {}, '2026-12-04')).toBe(4);
    expect(rollStep(g(1, 'ENDED', '2026-12-03T07:00:00'), true, { album: true }, '2026-12-04')).toBe(5);
    expect(rollStep(g(1, 'ENDED', '2026-12-03T07:00:00'), true, { album: true, work: true }, '2026-12-04')).toBe(6);
  });

  it('paperSummary는 이름을 한 번씩', () => {
    expect(paperSummary(['sea', 'sunrise', 'sea', 'nope'])).toBe('바다 · 일출');
  });
});
