import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 해피와 대화(DESIGN_PROMPT_happy-chat.md) — 규칙으로 뜻을 읽고 기존 맡기기 경로로 잇는다. 대화는 저장하지 않는다.
afterAll(closeDb);

const Y = new Date().getUTCFullYear() + 1;
const draft = {
  title: '한강 야경 출사', location: '한강', description: '야경을 같이 찍어요', shootTheme: '야경',
  startDateTime: `${Y}-04-03T19:00:00`, endDateTime: `${Y}-04-03T21:00:00`, recruitmentEndDateTime: `${Y}-04-02T21:00:00`,
  maxParticipants: 6, minParticipants: null,
};
const chat = (token: string | undefined, text: string) => call('POST', '/api/gatherings/agent/chat', { token, body: { text } });

describe.skipIf(IS_SPRING)('해피와 대화', () => {
  it('로그인 필요, 빈 말·너무 긴 말은 400', async () => {
    expect((await chat(undefined, '할 일 알려줘')).status).toBe(401);
    const u = await signupAndLogin();
    expect((await chat(u.token, '  ')).status).toBe(400);
    expect((await chat(u.token, '가'.repeat(201))).status).toBe(400);
  });

  it('모임 열기 → 계획 초안(저장 안 함)', async () => {
    const u = await signupAndLogin();
    const r = await chat(u.token, '다음 주 토요일 한강 야경 출사, 6명 모아줘');
    expect(r.status).toBe(200);
    expect(r.body.intent).toBe('OPEN');
    expect(r.body.plan.draft).toMatchObject({ location: '한강', maxParticipants: 6 });
    expect(r.body.items).toEqual([]);
    expect((await call('GET', '/api/gatherings/my', { token: u.token })).body).toEqual([]);
    const ask = await chat(u.token, '모임 열어줘');
    expect(ask.body).toMatchObject({ intent: 'OPEN_ASK', plan: null });
  });

  it('할 일 확인은 내가 연 모임만, 인스타는 사진 있는 참여 모임만', async () => {
    const host = await signupAndLogin();
    const other = await signupAndLogin();
    const s = await call('POST', '/api/gatherings/agent', { token: host.token, body: { goal: '야경', draft, auto: { recruitAgain: true, dayBefore: true } } });
    expect(s.status).toBe(200);
    const st = await chat(host.token, '할 일 확인해줘');
    expect(st.body.intent).toBe('STATUS');
    expect(st.body.items).toEqual([expect.objectContaining({ gatheringId: s.body.gatheringId, href: `/gatherings/${s.body.gatheringId}?tab=story` })]);
    expect((await chat(other.token, '할 일 확인해줘')).body.items).toEqual([]);
    const insta = await chat(host.token, '인스타 글 써줘');
    expect(insta.body).toMatchObject({ intent: 'INSTA', items: [] });
    expect((await chat(host.token, '안녕')).body.intent).toBe('HELP');
  });
});
