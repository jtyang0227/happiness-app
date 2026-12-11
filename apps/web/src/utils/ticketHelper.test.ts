import { describe, expect, it } from 'vitest';
import type { TicketSummary } from '@happiness/api-contract';
import { addMinutes, applyNotice, managerPlan } from './ticketHelper';

const wall = (s: string) => new Date(`${s.slice(0, 19)}Z`).getTime();

describe('applyNotice — 공지 값을 칸에 합치기', () => {
  const empty = { title: '내가 쓴 제목', location: '', startDateTime: '', endDateTime: '', recruitmentEndDateTime: '', ticketUrl: '', ticketVendor: '', phases: [{ name: '일반 예매', opensAt: '' }] };
  const notice = {
    source: 'AI' as const, title: '겨울 콘서트', venue: '올림픽홀', startDateTime: '2027-01-18T18:00', endDateTime: '',
    vendor: '멜론티켓', ticketUrl: 'https://ticket.melon.com/x', phases: [{ name: '팬클럽 선예매', opensAt: '2026-12-20T20:00' }, { name: '일반 예매', opensAt: '2026-12-23T20:00' }], warnings: [],
  };
  it('값이 있는 칸만, 끝은 3시간 뒤, 모집 마감은 첫 오픈 1시간 전', () => {
    const r = applyNotice(empty, notice, '2026-12-11T14:00');
    expect(r.form).toEqual({ title: '겨울 콘서트', location: '올림픽홀', startDateTime: '2027-01-18T18:00', endDateTime: '2027-01-18T21:00', recruitmentEndDateTime: '2026-12-20T19:00' });
    expect(r.phases).toHaveLength(2);
    expect(r.ticketVendor).toBe('멜론티켓');
    expect(r.filled).toContain('예매 오픈 2단계');
  });
  it('첫 오픈이 이미 지났으면 모집 마감은 시작 하루 전, 공지에 없는 제목은 그대로', () => {
    const r = applyNotice(empty, { ...notice, title: '' }, '2026-12-21T00:00');
    expect(r.form.title).toBe('내가 쓴 제목');
    expect(r.form.recruitmentEndDateTime).toBe('2027-01-17T18:00');
  });
  it('addMinutes는 날짜를 넘긴다', () => {
    expect(addMinutes('2026-12-31T23:30', 60)).toBe('2027-01-01T00:30');
  });
});

function ticket(over: Partial<TicketSummary> = {}): TicketSummary {
  return {
    gatheringId: 1, serverNow: '2026-12-11T12:00:00', vendor: '멜론티켓', url: null,
    phases: [{ id: 1, name: '일반 예매', opensAt: '2026-12-23T20:00:00', passed: false }], nextPhaseId: 1,
    bookedCount: 0, participantCount: 3, zoneDemand: [], resultCounts: { got: 0, failed: 0, waiting: 0 }, results: [],
    memberCount: 4, plannedCount: 2, canNudge: false, canPlan: true,
    myPlan: { viewMode: 'SEATED', items: [{ zone: 'R석', note: null }], togetherCount: 2, shared: false, booked: false, alerts: [], checklist: [], result: null, round: null, price: null, updatedAt: null },
    ...over,
  };
}
const before = wall('2026-12-11T12:00');
const after = wall('2026-12-24T12:00');

describe('managerPlan — 지금 할 일 하나', () => {
  it('일정이 없으면 모임장에겐 편집, 참여자에겐 기다림', () => {
    expect(managerPlan(ticket({ phases: [], canNudge: true }), before, wall).now.action.type).toBe('edit');
    expect(managerPlan(ticket({ phases: [] }), before, wall).now.action.type).toBe('none');
  });
  it('내 1순위가 없으면 그것부터', () => {
    const t = ticket();
    t.myPlan!.items = [];
    expect(managerPlan(t, before, wall).now.action.type).toBe('plan');
  });
  it('모임장은 안 정한 사람 다시 묻기', () => {
    const r = managerPlan(ticket({ canNudge: true }), before, wall);
    expect(r.now.action).toEqual({ type: 'nudge', kind: 'PLAN', count: 2 });
    expect(r.steps.find((s) => s.key === 'plan')!.label).toBe('좌석 선호 모으기 (2/4)');
  });
  it('참여자는 준비 체크리스트', () => {
    expect(managerPlan(ticket(), before, wall).now.title).toBe('예매 준비 0/5');
  });
  it('오픈 뒤엔 내 결과 → 모임장 결과 다시 묻기 → 끝', () => {
    expect(managerPlan(ticket(), after, wall).now.action.type).toBe('result');
    const mine = ticket({ canNudge: true, resultCounts: { got: 1, failed: 0, waiting: 0 } });
    mine.myPlan!.result = { state: 'GOT', zone: 'R석', count: 2 };
    expect(managerPlan(mine, after, wall).now.action).toEqual({ type: 'nudge', kind: 'RESULT', count: 3 });
    const all = ticket({ resultCounts: { got: 3, failed: 1, waiting: 0 } });
    all.myPlan!.result = { state: 'GOT', zone: 'R석', count: 2 };
    const r = managerPlan(all, after, wall);
    expect(r.now.title).toBe('예매가 모두 끝났어요');
    expect(r.steps.find((s) => s.key === 'open')!.done).toBe(true);
  });
});
