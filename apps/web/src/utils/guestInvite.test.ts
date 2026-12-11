import { describe, it, expect } from 'vitest';
import { parseInvite, inviteStart, inviteWhenText, inviteToForm, inviteCode, INVITE_WHATS, INVITE_WHENS } from './guestInvite';

// 2026-12-11 금요일 15:00
const now = new Date(2026, 11, 11, 15, 0);

describe('guestInvite', () => {
  it('공유 코드를 읽고 모르는 값은 null', () => {
    expect(parseInvite('night.sat')?.what.label).toBe('야경');
    expect(parseInvite('night.mon')).toBeNull();
    expect(parseInvite('<script>.sat')).toBeNull();
    expect(parseInvite(null)).toBeNull();
    expect(inviteCode(INVITE_WHATS[0], INVITE_WHENS[0])).toBe('night.sat');
  });
  it('이번 토·일·다음 주 토 날짜', () => {
    expect(inviteStart(INVITE_WHENS[0], now)).toBe('2026-12-12T17:00');
    expect(inviteStart(INVITE_WHENS[1], now)).toBe('2026-12-13T09:00');
    expect(inviteStart(INVITE_WHENS[2], now)).toBe('2026-12-19T15:00');
  });
  it('토요일 저녁이 지나면 다음 토요일', () => {
    expect(inviteStart(INVITE_WHENS[0], new Date(2026, 11, 12, 18, 0))).toBe('2026-12-19T17:00');
  });
  it('초대장 날짜 글자와 폼 값', () => {
    expect(inviteWhenText(INVITE_WHENS[0], now)).toBe('12월 12일 (토) 17:00 – 20:00');
    const f = inviteToForm(INVITE_WHATS[0], INVITE_WHENS[0], now);
    expect(f.title).toBe('반포 다리 아래, 불 켜질 때 모여요');
    expect(f.location).toBe('한강 반포대교 남단');
    expect(f.startDateTime).toBe('2026-12-12T17:00');
  });
});
