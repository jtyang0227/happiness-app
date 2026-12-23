import { describe, expect, it } from 'vitest';
import { checkOptions, closesLabel, dayLabel, defaultClosesAt, formTimesFor, suggestOptions, timeLabel } from './datePoll';

const now = new Date(2026, 11, 16, 18, 0); // 12월 16일(수) 18:00 로컬

describe('다음 출사 날짜 투표 규칙', () => {
  it('날짜·시간 글자', () => {
    expect(dayLabel('2026-12-26T17:00:00')).toBe('12월 26일(토)');
    expect(timeLabel('2026-12-26T17:00:00')).toBe('오후 5시');
    expect(timeLabel('2026-12-26T10:30:00')).toBe('오전 10시 30분');
    expect(timeLabel('2026-12-26T12:00:00')).toBe('오후 12시');
    expect(closesLabel('2026-12-19T21:00:00')).toBe('12월 19일 밤 9시');
  });

  it('후보 제안 — 같은 요일·시각, 5일 뒤부터 한 주씩', () => {
    // 지난 모임: 12월 12일(토) 17:00 → 12월 21일 이후 첫 토요일 26일부터
    expect(suggestOptions('2026-12-12T17:00:00', now)).toEqual(['2026-12-26T17:00', '2027-01-02T17:00', '2027-01-09T17:00']);
  });

  it('마감 기본값 — 사흘 뒤 밤 9시, 너무 늦으면 첫 후보 전날', () => {
    expect(defaultClosesAt('2026-12-26T17:00', now)).toBe('2026-12-19T21:00');
    expect(defaultClosesAt('2026-12-18T17:00', now)).toBe('2026-12-17T21:00');
  });

  it('검사', () => {
    expect(checkOptions(['2026-12-26T17:00', ''], '2026-12-19T21:00', now)).toMatch('2~4개');
    expect(checkOptions(['2026-12-26T17:00', '2026-12-26T17:00'], '2026-12-19T21:00', now)).toMatch('2~4개');
    expect(checkOptions(['2026-12-26T17:00', '2027-01-02T17:00'], '2026-12-27T21:00', now)).toMatch('앞서야');
    expect(checkOptions(['2026-12-26T17:00', '2027-01-02T17:00'], '2026-12-16T10:00', now)).toMatch('지금보다');
    expect(checkOptions(['2026-12-26T17:00', '2027-01-02T17:00'], '2026-12-19T21:00', now)).toBeNull();
  });

  it('새 모임 시각 — 지난 모임 길이 그대로, 모집 마감은 전날 밤 9시', () => {
    expect(formTimesFor('2027-01-02T17:00:00', '2026-12-12T17:00:00', '2026-12-12T20:00:00', now)).toEqual({
      startDateTime: '2027-01-02T17:00', endDateTime: '2027-01-02T20:00', recruitmentEndDateTime: '2027-01-01T21:00',
    });
    expect(formTimesFor('2026-12-17T10:00:00', '', '', new Date(2026, 11, 16, 22, 0))?.recruitmentEndDateTime).toBe('');
  });
});
