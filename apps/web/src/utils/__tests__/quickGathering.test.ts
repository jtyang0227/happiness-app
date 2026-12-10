import { describe, it, expect } from 'vitest';
import { nextWeekday, quickDefaults } from '../quickGathering';

describe('nextWeekday', () => {
  it('다가오는 토요일 10시', () => {
    // 2026-12-10(목) 17:00
    expect(nextWeekday(6, 10, new Date(2026, 11, 10, 17, 0))).toBe('2026-12-12T10:00');
  });
  it('오늘이 그 요일이고 아직 그 시각 전이면 오늘', () => {
    expect(nextWeekday(6, 10, new Date(2026, 11, 12, 8, 0))).toBe('2026-12-12T10:00');
  });
  it('오늘이 그 요일이지만 시각이 지났으면 다음 주', () => {
    expect(nextWeekday(6, 10, new Date(2026, 11, 12, 11, 0))).toBe('2026-12-19T10:00');
  });
});

describe('quickDefaults', () => {
  const now = new Date(2026, 11, 10, 17, 0);
  it('종료 2시간 뒤, 모집 마감 1시간 전, 제목 자동', () => {
    expect(quickDefaults('2026-12-12T10:00', ' 서울숲 ', now)).toEqual({
      endDateTime: '2026-12-12T12:00', recruitmentEndDateTime: '2026-12-12T09:00', title: '서울숲 출사',
    });
  });
  it('1시간 전이 이미 지났으면 모집 마감 = 시작 시각', () => {
    expect(quickDefaults('2026-12-10T17:30', '성수', now).recruitmentEndDateTime).toBe('2026-12-10T17:30');
  });
});
