import { describe, it, expect } from 'vitest';
import { pickHomeNow, aspectOf } from './homeNow';

const base = { next: null, todayKey: '2026-12-06', unreadInquiries: 0, bookingRequests: 0, recruiting: 0, firstStepsVisible: false };
const g = (start: string, status = 'SCHEDULED') => ({ id: 7, title: '경포 일출', status, startDateTime: start, location: '강릉' });

describe('pickHomeNow', () => {
  it('내일 출사가 새 문의보다 먼저', () => {
    const r = pickHomeNow({ ...base, next: g('2026-12-07T07:00:00'), unreadInquiries: 2 });
    expect(r.main?.kind).toBe('outing');
    expect(r.main?.eyebrow).toBe('내일 출사');
    expect(r.chips.map(c => c.key)).toEqual(['inquiry']);
  });
  it('먼 출사보다 새 문의·예약이 먼저', () => {
    const r = pickHomeNow({ ...base, next: g('2026-12-20T07:00:00'), unreadInquiries: 1, bookingRequests: 3 });
    expect(r.main?.kind).toBe('inquiry');
    expect(r.chips.map(c => c.key)).toEqual(['booking', 'outing']);
    expect(r.chips[1].label).toBe('출사 D-14');
  });
  it('진행 중 출사', () => {
    expect(pickHomeNow({ ...base, next: g('2026-12-01T07:00:00', 'ONGOING') }).main?.eyebrow).toBe('지금 출사 중');
  });
  it('새 회원은 큰 카드 없음, 아니면 모집 중·만들기', () => {
    expect(pickHomeNow({ ...base, firstStepsVisible: true, recruiting: 3 }).main).toBeNull();
    expect(pickHomeNow({ ...base, recruiting: 3 }).main?.kind).toBe('recruiting');
    expect(pickHomeNow(base).main?.kind).toBe('create');
  });
});

describe('aspectOf', () => {
  it('비율 문자열', () => {
    expect(aspectOf('4:5')).toBe('4 / 5');
    expect(aspectOf('16:9')).toBe('16 / 9');
    expect(aspectOf('')).toBeNull();
    expect(aspectOf('free')).toBeNull();
  });
});
