import { describe, expect, it } from 'vitest';
import { checklistFor, ticketStage } from './ticketAssist';

describe('티켓 예매 돕기', () => {
  it('팬클럽 단계가 있을 때만 팬클럽 인증 항목', () => {
    expect(checklistFor(['일반 예매']).map((c) => c.key)).not.toContain('FANCLUB');
    expect(checklistFor(['팬클럽 선예매', '일반 예매']).map((c) => c.key)).toContain('FANCLUB');
  });

  it('카드 단계: 준비 → 1분 전 오픈 직전 → 오픈 뒤 3분 지금 → 결과', () => {
    expect(ticketStage(3600000, null)).toBe('prepare');
    expect(ticketStage(60000, null)).toBe('imminent');
    expect(ticketStage(5000, null)).toBe('imminent');
    expect(ticketStage(null, 1000)).toBe('go');
    expect(ticketStage(3600000, 60000)).toBe('go');
    expect(ticketStage(null, 4 * 60000)).toBe('after');
    expect(ticketStage(3600000, 4 * 60000)).toBe('after');
    expect(ticketStage(30000, 4 * 60000)).toBe('imminent');
    expect(ticketStage(null, null)).toBe('prepare');
  });
});
