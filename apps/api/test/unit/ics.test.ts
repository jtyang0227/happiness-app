import { describe, expect, it } from 'vitest';
import { buildIcs, escapeText, fold } from '../../src/common/ics.js';

describe('ics', () => {
  it('특수문자 이스케이프', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\;c\\\\d\\ne');
  });
  it('75바이트 넘는 줄은 한글을 자르지 않고 접는다', () => {
    const line = `SUMMARY:${'가'.repeat(60)}`;
    const folded = fold(line).split('\r\n');
    expect(folded.length).toBeGreaterThan(1);
    for (const l of folded) expect(Buffer.byteLength(l, 'utf8')).toBeLessThanOrEqual(75);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(line);
  });
  it('하루 종일은 다음 날까지, 시간 일정은 한국 시간 그대로 + 알림', () => {
    const ics = buildIcs([
      { uid: 'a', title: '종일', start: new Date(Date.UTC(2027, 0, 31)), end: new Date(Date.UTC(2027, 0, 31)), allDay: true },
      { uid: 'b', title: '출사', start: new Date(Date.UTC(2027, 0, 31, 10)), end: new Date(Date.UTC(2027, 0, 31, 12)), allDay: false, alarmMinutes: 60, location: '반포, 한강' },
    ], 'cal', new Date(Date.UTC(2026, 10, 29, 1, 2, 3)));
    expect(ics).toContain('DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201');
    expect(ics).toContain('DTSTART;TZID=Asia/Seoul:20270131T100000\r\nDTEND;TZID=Asia/Seoul:20270131T120000');
    expect(ics).toContain('LOCATION:반포\\, 한강');
    expect(ics).toContain('DTSTAMP:20261129T010203Z');
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});
