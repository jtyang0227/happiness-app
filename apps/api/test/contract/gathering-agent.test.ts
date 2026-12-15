import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, notificationsOf, setGatheringStatus, setGatheringTimes } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 해피 에이전트 "맡기기 + 진행표"(PLANNING_happy-agent.md) — 새 API에만 있는 동작.
afterAll(closeDb);

const Y = new Date().getUTCFullYear() + 1;
const draft = {
  title: '한강 야경 출사', location: '한강', description: '야경을 같이 찍어요', shootTheme: '야경',
  startDateTime: `${Y}-04-03T19:00:00`, endDateTime: `${Y}-04-03T21:00:00`, recruitmentEndDateTime: `${Y}-04-02T21:00:00`,
  maxParticipants: 6, minParticipants: null,
};
const auto = { recruitAgain: true, dayBefore: true };
// 배치는 Rust 서버 바이너리의 batch 명령으로 돌린다(RS_BIN으로 바꿀 수 있음).
const RS_BIN = process.env.RS_BIN ?? fileURLToPath(new URL('../../../api-rs/target/release/happiness-api-rs', import.meta.url));
const runBatch = () => execFileSync(RS_BIN, ['batch', 'gathering-reminders'], { stdio: 'pipe', timeout: 60000 });
/** 지금부터 h시간 뒤의 한국 시간 벽시계 값 */
const wallIn = (h: number) => new Date(Date.now() + (9 + h) * 3_600_000).toISOString().slice(0, 19);
const kstHour = new Date(Date.now() + 9 * 3_600_000).getUTCHours();
const NIGHT = kstHour >= 22 || kstHour < 8;
const follow = (fan: { id: number; token: string }, hostId: number) => call('POST', `/api/follows?followerId=${fan.id}&followingId=${hostId}`, { token: fan.token });
const join = (id: number, token: string) => call('POST', `/api/gatherings/${id}/participation`, { token, body: { status: 'PARTICIPATING' } });

describe.skipIf(IS_SPRING)('해피 에이전트 — 맡기기 + 진행표', () => {
  it('한 줄 → 계획: 로그인 필요, 저장 안 함', async () => {
    expect((await call('POST', '/api/gatherings/agent/plan', { body: { text: '토요일 한강' } })).status).toBe(401);
    const u = await signupAndLogin();
    expect((await call('POST', '/api/gatherings/agent/plan', { token: u.token, body: { text: 'a' } })).status).toBe(400);
    const r = await call('POST', '/api/gatherings/agent/plan', { token: u.token, body: { text: '다음 주 토요일 한강 야경 출사, 6명 모아줘' } });
    expect(r.status).toBe(200);
    expect(r.body.draft).toMatchObject({ title: '한강 야경 출사', location: '한강', maxParticipants: 6, shootTheme: '야경', missing: [] });
    expect(r.body.draft.startDateTime).toMatch(/T19:00:00$/);
    expect(r.body.steps.map((s: { key: string }) => s.key)).toEqual(['OPEN', 'FIRST_NUDGE', 'RECRUIT_AGAIN', 'ANSWER', 'CLOSE', 'DAY_BEFORE', 'WRAP', 'NEXT']);
    expect(r.body.questions).toEqual([]);
    expect((await call('POST', '/api/gatherings/agent/plan', { token: u.token, body: { text: '내일 일출 출사' } })).body.questions).toHaveLength(1);
  });

  it('맡기기 → 첫 알림 확인 → 보내기 → 진행표 기록, 남은 모임장만', async () => {
    const host = await signupAndLogin();
    const [fan, stranger] = await Promise.all([signupAndLogin(), signupAndLogin()]);
    await follow(fan, host.id);

    expect((await call('POST', '/api/gatherings/agent', { token: host.token, body: { goal: 'x', draft: { ...draft, startDateTime: '2000-01-01T10:00:00' }, auto } })).status).toBe(400);
    const s = await call('POST', '/api/gatherings/agent', { token: host.token, body: { goal: '토요일 한강 야경', draft, auto } });
    expect(s.status).toBe(200);
    const id = s.body.gatheringId;
    expect(s.body.board).toMatchObject({ entrusted: true, status: 'ACTIVE', goal: '토요일 한강 야경', auto });
    expect(s.body.board.confirms).toEqual([expect.objectContaining({ step: 'FIRST_NUDGE', recipientCount: 1 })]);
    expect(s.body.board.todo.map((t: { step: string }) => t.step)).toEqual(expect.arrayContaining(['RECRUIT_AGAIN', 'DAY_BEFORE', 'WRAP', 'NEXT']));
    expect((await call('GET', `/api/gatherings/${id}`)).body.title).toBe('한강 야경 출사');

    expect((await call('GET', `/api/gatherings/${id}/agent`, { token: stranger.token })).status).toBe(403);
    expect((await call('POST', `/api/gatherings/${id}/agent/confirm`, { token: stranger.token, body: { step: 'FIRST_NUDGE', action: 'DO' } })).status).toBe(403);
    expect((await call('POST', `/api/gatherings/${id}/agent/confirm`, { token: host.token, body: { step: 'WRAP', action: 'DO' } })).status).toBe(409);
    expect((await call('POST', `/api/gatherings/${id}/agent/confirm`, { token: host.token, body: { step: 'NOPE', action: 'DO' } })).status).toBe(400);

    const c = await call('POST', `/api/gatherings/${id}/agent/confirm`, { token: host.token, body: { step: 'FIRST_NUDGE', action: 'DO' } });
    expect(c.status).toBe(200);
    expect(c.body.sent).toBe(1);
    expect(c.body.board.confirms).toEqual([]);
    expect(c.body.board.done.map((d: { step: string }) => d.step)).toEqual(['OPEN', 'FIRST_NUDGE']);
    expect(await notificationsOf(fan.id, 'RECRUIT_NUDGE')).toHaveLength(1);
    // 해피 카드의 "더 모으기"도 이미 보낸 것으로 본다
    expect((await call('GET', `/api/gatherings/${id}/helper/nudge`, { token: host.token })).body.alreadySent).toBe(true);

    // 맡긴 일 행은 알림 목록에 보이지 않고 배지 수에도 안 든다
    const list = (await call('GET', '/api/gatherings/notifications?page=0&size=50', { token: host.token })).body;
    const types = (list.data?.content ?? list.content ?? []).map((n: { type: string }) => n.type);
    expect(types).not.toContain('AGENT_JOB');
  });

  it('이미 연 모임 맡기기·두 번은 409, 멈추면 확인 없음, 안 함은 넘어감', async () => {
    const host = await signupAndLogin();
    const fan = await signupAndLogin();
    await follow(fan, host.id);
    const g = (await call('POST', '/api/gatherings', { token: host.token, body: draft })).body;
    const none = (await call('GET', `/api/gatherings/${g.id}/agent`, { token: host.token })).body;
    expect(none).toMatchObject({ entrusted: false, canEntrust: true, status: null });

    const e = await call('POST', `/api/gatherings/${g.id}/agent`, { token: host.token, body: { auto: { recruitAgain: false, dayBefore: true } } });
    expect(e.status).toBe(200);
    // 이미 연 모임은 목표가 제목과 같아 따로 보여 주지 않는다
    expect(e.body).toMatchObject({ entrusted: true, goal: null, auto: { recruitAgain: false, dayBefore: true } });
    expect((await call('POST', `/api/gatherings/${g.id}/agent`, { token: host.token, body: { auto } })).status).toBe(409);

    const p = await call('PUT', `/api/gatherings/${g.id}/agent`, { token: host.token, body: { status: 'PAUSED' } });
    expect(p.body).toMatchObject({ status: 'PAUSED', confirms: [] });
    expect((await call('POST', `/api/gatherings/${g.id}/agent/confirm`, { token: host.token, body: { step: 'FIRST_NUDGE', action: 'DO' } })).status).toBe(409);
    const r = await call('PUT', `/api/gatherings/${g.id}/agent`, { token: host.token, body: { status: 'ACTIVE', auto: { recruitAgain: true } } });
    expect(r.body).toMatchObject({ status: 'ACTIVE', auto: { recruitAgain: true, dayBefore: true } });

    const k = await call('POST', `/api/gatherings/${g.id}/agent/confirm`, { token: host.token, body: { step: 'FIRST_NUDGE', action: 'SKIP' } });
    expect(k.body.sent).toBe(0);
    expect(k.body.board.confirms).toEqual([]);
    expect(await notificationsOf(fan.id, 'RECRUIT_NUDGE')).toHaveLength(0);
  });

  it('해피가 모르는 질문은 참여자만 모임장에게 넘긴다(이름 없이)', async () => {
    const host = await signupAndLogin();
    const [mate, outsider] = await Promise.all([signupAndLogin(), signupAndLogin()]);
    const s = await call('POST', '/api/gatherings/agent', { token: host.token, body: { goal: '야경', draft, auto } });
    const id = s.body.gatheringId;
    await join(id, mate.token);
    const q = '근처에 편의점이 있을까요?';
    const out = await call('POST', `/api/gatherings/${id}/helper/ask`, { token: outsider.token, body: { question: q } });
    expect(out.body.forwarded).toBeUndefined();
    const a = await call('POST', `/api/gatherings/${id}/helper/ask`, { token: mate.token, body: { question: q } });
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ source: 'NONE', forwarded: true });
    const got = await notificationsOf(host.id, 'AGENT_QUESTION');
    expect(got).toHaveLength(1);
    expect(got[0].message).toContain(q);
    expect((await call('GET', `/api/gatherings/${id}/agent`, { token: host.token })).body.questionCount).toBe(1);
  });

  it('끝난 뒤: 고마움 보내기 → 다음 제안은 링크', async () => {
    const host = await signupAndLogin();
    const mate = await signupAndLogin();
    const s = await call('POST', '/api/gatherings/agent', { token: host.token, body: { goal: '야경', draft, auto } });
    const id = s.body.gatheringId;
    await join(id, mate.token);
    // 한국 시간 벽시계로 5시간 전에 끝난 모임
    const wall = (h: number) => new Date(Date.now() + (9 - h) * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
    await setGatheringTimes(id, wall(7), wall(5));
    await setGatheringStatus(id, 'ENDED');
    const b = (await call('GET', `/api/gatherings/${id}/agent`, { token: host.token })).body;
    // 끝나면 마무리와 다음 제안이 함께 진행표에 뜬다(다음 제안 확인 알림만 반나절 뒤)
    expect(b.confirms.map((c: { step: string }) => c.step)).toEqual(['WRAP', 'NEXT']);
    const w = await call('POST', `/api/gatherings/${id}/agent/confirm`, { token: host.token, body: { step: 'WRAP', action: 'DO' } });
    expect(w.body.sent).toBe(1);
    const msg = await notificationsOf(mate.id, 'GATHERING_WRAP');
    expect(msg).toHaveLength(1);
    expect(msg[0].message).toContain('해피가 대신 보냄');
    expect(w.body.board.done.map((d: { step: string }) => d.step)).toContain('WRAP');
    expect(w.body.board.todo).toEqual([]);
    expect(w.body.board.confirms.map((c: { step: string }) => c.step)).toEqual(['NEXT']);
    const n = await call('POST', `/api/gatherings/${id}/agent/confirm`, { token: host.token, body: { step: 'NEXT', action: 'DO' } });
    expect(n.body.link).toBe(`/gatherings/new?from=${id}`);
    expect(n.body.board.status).toBe('DONE');
  });

  // 자동 단계는 밤 10시~아침 8시(한국 시간)에 보류되므로 그 시간에는 건너뛴다
  it.skipIf(NIGHT)('배치: 때가 된 자동 단계(다시 모으기·전날 안내)를 하고, 확인할 일은 모임장에게 한 번 알린다', async () => {
    const host = await signupAndLogin();
    const [fan, mate] = await Promise.all([signupAndLogin(), signupAndLogin()]);
    await follow(fan, host.id);
    const d = { ...draft, startDateTime: wallIn(20), endDateTime: wallIn(22), recruitmentEndDateTime: wallIn(10) };
    const s = await call('POST', '/api/gatherings/agent', { token: host.token, body: { goal: '야경', draft: d, auto } });
    const id = s.body.gatheringId;
    await join(id, mate.token);
    runBatch();
    runBatch(); // 두 번 돌아도 한 번만
    const again = await notificationsOf(fan.id, 'RECRUIT_AGAIN');
    expect(again).toHaveLength(1);
    expect(again[0].message).toContain('해피가 대신 보냄');
    const day = await notificationsOf(mate.id, 'GATHERING_REMINDER_DAY');
    expect(day).toHaveLength(1);
    expect(day[0].message).toContain('해피가 대신 보냄');
    expect(await notificationsOf(host.id, 'AGENT_ASK')).toHaveLength(1); // 첫 알림 확인 대기
    const b = (await call('GET', `/api/gatherings/${id}/agent`, { token: host.token })).body;
    const auto2 = b.done.filter((x: { automatic: boolean }) => x.automatic).map((x: { step: string }) => x.step);
    expect(auto2.sort()).toEqual(['DAY_BEFORE', 'RECRUIT_AGAIN']);
  });
});
