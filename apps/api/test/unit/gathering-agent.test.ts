import { describe, expect, it } from 'vitest';
import {
  agentFinished, agentGuard, AgentRecords, agentSteps, BY_HAPPY, dayBeforeMessage, decodeFlags, defaultRecruitEnd, encodeFlags,
  memoryFrom, memoryLines, parseGoal, questionMessage, recruitAgainMessage,
} from '../../src/gathering/gathering-agent.js';
import type { HelperFacts } from '../../src/gathering/gathering-helper.js';

// 2027-03-24(수) 10:00 한국 시간(벽시계)
const NOW = new Date(Date.UTC(2027, 2, 24, 10, 0));
const NO_MEMORY = memoryFrom([]);
const wall = (d: Date) => `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;

describe('parseGoal — 한 줄 해석', () => {
  it('다음 주 토요일 한강 야경 6명', () => {
    const d = parseGoal('다음 주 토요일 한강 야경 출사, 6명 모아줘', NOW, NO_MEMORY);
    expect(wall(d.start)).toBe('4/3 19:00'); // 다음 주 = 3/29(월)~ → 토요일 4/3, 야경은 19시
    expect(d.location).toBe('한강');
    expect(d.maxParticipants).toBe(6);
    expect(d.shootTheme).toBe('야경');
    expect(d.title).toBe('한강 야경 출사');
    expect(d.guessed).toEqual(['time']);
    expect(d.missing).toEqual([]);
    expect(wall(d.end)).toBe('4/3 21:00');
    expect(wall(d.recruitEnd)).toBe('4/2 21:00');
  });

  it('날짜·시각·인원 범위', () => {
    const d = parseGoal('4월 10일 오후 3시 반 서울숲 인물 스냅 4~8명', NOW, NO_MEMORY);
    expect(wall(d.start)).toBe('4/10 15:30');
    expect(d.minParticipants).toBe(4);
    expect(d.maxParticipants).toBe(8);
    expect(d.location).toBe('서울숲');
    expect(d.guessed).toEqual([]);
  });

  it('지난 날짜는 내년, 오전·오후 없는 2시는 오후로 짐작', () => {
    const d = parseGoal('1/5 2시 남산', NOW, NO_MEMORY);
    expect(d.start.getUTCFullYear()).toBe(2028);
    expect(wall(d.start)).toBe('1/5 14:00');
    expect(d.guessed).toContain('time');
  });

  it('장소가 없고 기억도 없으면 물어볼 것', () => {
    const d = parseGoal('내일 일출 출사 해줘', NOW, NO_MEMORY);
    expect(wall(d.start)).toBe('3/25 6:00');
    expect(d.missing).toEqual(['location']);
    expect(d.guessed).toEqual(expect.arrayContaining(['time', 'count']));
  });

  it('날짜가 없으면 기억한 요일·장소로 짐작', () => {
    const past = [0, 1, 2].map((i) => ({
      start: new Date(Date.UTC(2027, 1, 6 + i * 7, 19, 0)), end: new Date(Date.UTC(2027, 1, 6 + i * 7, 21, 0)), maxParticipants: 5, location: '성수동',
    }));
    const m = memoryFrom(past);
    expect(memoryLines(m)).toEqual(['토요일 19:00에 자주 열어요', '보통 5명으로 모아요', '자주 가는 곳: 성수동']);
    const d = parseGoal('출사 모아줘', NOW, m);
    expect(wall(d.start)).toBe('3/27 19:00');
    expect(d.location).toBe('성수동');
    expect(d.maxParticipants).toBe(5);
    expect(d.guessed).toEqual(['date', 'time', 'count', 'location']);
  });

  it('태그는 지우고 200자까지만', () => {
    const d = parseGoal(`<b>토요일</b> 망원 ${'가'.repeat(300)}`, NOW, NO_MEMORY);
    expect(d.title).not.toContain('<');
    expect(d.location.length).toBeLessThanOrEqual(60);
  });

  it('모집 마감 — 내일 새벽 모임은 오늘 밤 21시, 오늘 저녁 모임은 시작 2시간 전', () => {
    const dawn = new Date(Date.UTC(2027, 2, 25, 6, 0));
    expect(wall(defaultRecruitEnd(dawn, NOW))).toBe('3/24 21:00');
    const tonight = new Date(Date.UTC(2027, 2, 24, 19, 0));
    expect(wall(defaultRecruitEnd(tonight, NOW))).toBe('3/24 17:00');
    const soon = new Date(Date.UTC(2027, 2, 24, 11, 30));
    expect(defaultRecruitEnd(soon, NOW).getTime()).toBeGreaterThan(NOW.getTime());
  });
});

describe('설정 비트', () => {
  it('왕복', () => {
    const f = { recruitAgain: true, dayBefore: false, paused: true, finished: false, skipped: ['WRAP' as const, 'NEXT' as const] };
    expect(decodeFlags(encodeFlags(f))).toEqual(f);
    expect(decodeFlags(null).skipped).toEqual([]);
  });
});

const base: HelperFacts = {
  title: '한강 야경 출사', category: null, status: 'RECRUITING', location: '한강', locationIntro: '반포대교 남단 분수대 앞',
  start: new Date(Date.UTC(2027, 3, 3, 19, 0)), end: new Date(Date.UTC(2027, 3, 3, 21, 0)), recruitEnd: new Date(Date.UTC(2027, 3, 2, 21, 0)),
  fee: null, shootTheme: '야경', preparationNote: '삼각대', description: null, detailDescription: null,
  maxParticipants: 6, minParticipants: null, participantCount: 2, waitingCount: 0,
};
const flags = decodeFlags(encodeFlags({ recruitAgain: true, dayBefore: false, paused: false, finished: false, skipped: [] }));
const rec = (o: Partial<AgentRecords> = {}): AgentRecords => ({ done: new Map(), nudgeAt: null, dayReminderSent: false, questions: 0, ...o });
const state = (f: HelperFacts, now: Date, r = rec(), fl = flags) => Object.fromEntries(agentSteps(f, NOW, fl, r, now).map((s) => [s.key, s.state]));

describe('agentSteps — 진행표', () => {
  it('맡긴 직후: 첫 알림은 확인, 나머지는 나중', () => {
    const s = state(base, NOW);
    expect(s).toMatchObject({ OPEN: 'DONE', FIRST_NUDGE: 'CONFIRM', RECRUIT_AGAIN: 'LATER', ANSWER: 'ONGOING', CLOSE: 'LATER', DAY_BEFORE: 'LATER', WRAP: 'LATER', NEXT: 'LATER' });
  });

  it('마감 48시간 안 + 자리 남음: 자동이면 DUE, 꽉 차면 지나감', () => {
    const t = new Date(Date.UTC(2027, 3, 1, 12, 0));
    expect(state(base, t, rec({ nudgeAt: NOW })).RECRUIT_AGAIN).toBe('DUE');
    expect(state({ ...base, participantCount: 6 }, t).RECRUIT_AGAIN).toBe('PASSED');
    expect(state(base, t, rec(), { ...flags, recruitAgain: false }).RECRUIT_AGAIN).toBe('CONFIRM');
  });

  it('전날 안내: 묻기로 둔 경우 확인, 기본 리마인더가 먼저 갔으면 지나감', () => {
    const t = new Date(Date.UTC(2027, 3, 2, 20, 0));
    const f = { ...base, status: 'SCHEDULED' };
    expect(state(f, t).DAY_BEFORE).toBe('CONFIRM');
    expect(state(f, t, rec(), { ...flags, dayBefore: true }).DAY_BEFORE).toBe('DUE');
    expect(state(f, t, rec({ dayReminderSent: true })).DAY_BEFORE).toBe('PASSED');
    expect(state({ ...f, participantCount: 0 }, t).DAY_BEFORE).toBe('PASSED');
  });

  it('끝난 뒤: 마무리·다음 제안 확인, 건너뛰면 끝, "출사가 끝나면"', () => {
    const f = { ...base, status: 'ENDED' };
    const t1 = new Date(Date.UTC(2027, 3, 3, 22, 0));
    expect(state(f, t1)).toMatchObject({ WRAP: 'CONFIRM', NEXT: 'CONFIRM' });
    expect(agentSteps(f, NOW, flags, rec(), NOW).find((s) => s.key === 'WRAP')?.when).toBe('출사가 끝나면');
    const t2 = new Date(Date.UTC(2027, 3, 4, 10, 0));
    const steps = agentSteps(f, NOW, { ...flags, skipped: ['NEXT'] }, rec(), t2);
    expect(agentFinished(steps)).toBe(true);
    expect(steps.find((s) => s.key === 'ANSWER')).toBeUndefined();
  });

  it('한 일 기록이 있으면 DONE', () => {
    expect(state(base, NOW, rec({ done: new Map([[1, NOW]]) })).FIRST_NUDGE).toBe('DONE');
  });
});

describe('감시 규칙', () => {
  const ok = { automatic: true, now: new Date(Date.UTC(2027, 3, 2, 12, 0)), ownerStatus: 'ACTIVE', recipientCount: 10, paused: false };
  it('통과', () => expect(agentGuard(ok)).toBeNull());
  it('밤 10시~아침 8시 자동은 보류, 직접 누르면 보냄', () => {
    const night = new Date(Date.UTC(2027, 3, 2, 23, 0));
    expect(agentGuard({ ...ok, now: night })).toMatch(/^HOLD/);
    expect(agentGuard({ ...ok, now: night, automatic: false })).toBeNull();
  });
  it('정지 모임장·멈춤·200명 초과·0명', () => {
    expect(agentGuard({ ...ok, ownerStatus: 'SUSPENDED' })).toContain('멈췄');
    expect(agentGuard({ ...ok, paused: true })).toContain('멈춰');
    expect(agentGuard({ ...ok, recipientCount: 201 })).toContain('200명');
    expect(agentGuard({ ...ok, recipientCount: 0 })).toBe('보낼 사람이 없어요.');
  });
});

describe('보내는 글', () => {
  it('해피가 대신 보냈다고 밝히고 300자 안', () => {
    const long = { ...base, title: '가'.repeat(290) };
    for (const m of [recruitAgainMessage(base, '하늘'), dayBeforeMessage(base), recruitAgainMessage(long, null)]) {
      expect(m.endsWith(BY_HAPPY)).toBe(true);
      expect(m.length).toBeLessThanOrEqual(300);
    }
    expect(recruitAgainMessage(base, '하늘')).toContain('자리가 4개');
    expect(dayBeforeMessage(base)).toContain('준비물: 삼각대');
  });
  it('넘긴 질문은 120자만, 이름 없음', () => {
    const m = questionMessage('모임', `주차${'요'.repeat(200)}`);
    expect(m.length).toBeLessThanOrEqual(300);
    expect(m).toContain('참여자 질문');
  });
});
