import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, notificationsOf, setGatheringStatus, setGatheringTimes } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 모임 속 도우미 "해피"(PLANNING_gathering-helper.md) — 새 API에만 있는 동작.
afterAll(closeDb);

const Y = new Date().getUTCFullYear() + 1;
const base = {
  location: '성수역 3번 출구', maxParticipants: 4, preparationNote: '여분 배터리',
  startDateTime: `${Y}-03-27T10:00:00`, endDateTime: `${Y}-03-27T18:00:00`, recruitmentEndDateTime: `${Y}-03-26T21:00:00`,
};
const create = async (token: string, body: Record<string, unknown> = {}) =>
  (await call('POST', '/api/gatherings', { token, body: { title: '성수 필름 산책', ...base, ...body } })).body;
const join = (id: number, token: string, status = 'PARTICIPATING') => call('POST', `/api/gatherings/${id}/participation`, { token, body: { status } });
const follow = (fan: { id: number; token: string }, hostId: number) => call('POST', `/api/follows?followerId=${fan.id}&followingId=${hostId}`, { token: fan.token });

describe.skipIf(IS_SPRING)('모임 속 도우미 해피', () => {
  it('더 모으기: 로그인·모임장만, 미리보기 수 = 팔로워 ∪ 지난 모임 참여자 − 응답자 − 차단', async () => {
    const host = await signupAndLogin();
    const [fan, pastMate, joined, blocked, stranger] = await Promise.all(Array.from({ length: 5 }, () => signupAndLogin()));
    // 지난 모임(끝남)에 참여했던 사람
    const past = await create(host.token, { title: '지난 출사' });
    await join(past.id, pastMate.token);
    await setGatheringStatus(past.id, 'ENDED');
    await follow(fan, host.id);
    await follow(joined, host.id);
    await follow(blocked, host.id);
    await call('POST', `/api/blocks/${host.id}`, { token: blocked.token });
    const g = await create(host.token);
    await join(g.id, joined.token);

    expect((await call('GET', `/api/gatherings/${g.id}/helper/nudge`)).status).toBe(401);
    expect((await call('GET', `/api/gatherings/${g.id}/helper/nudge`, { token: stranger.token })).status).toBe(403);
    expect((await call('POST', `/api/gatherings/${g.id}/helper/nudge`, { token: stranger.token })).status).toBe(403);

    const p = (await call('GET', `/api/gatherings/${g.id}/helper/nudge`, { token: host.token })).body;
    expect(p).toMatchObject({ canSend: true, alreadySent: false, sentCount: 0, recipientCount: 2, reason: null });
    expect(p.message).toContain("'성수 필름 산책' 출사에 자리가 3개 남았어요");

    const sent = await call('POST', `/api/gatherings/${g.id}/helper/nudge`, { token: host.token });
    expect(sent.status).toBe(200);
    expect(sent.body).toEqual({ sent: 2 });
    expect(await notificationsOf(fan.id, 'RECRUIT_NUDGE')).toHaveLength(1);
    expect(await notificationsOf(pastMate.id, 'RECRUIT_NUDGE')).toHaveLength(1);
    expect(await notificationsOf(joined.id, 'RECRUIT_NUDGE')).toHaveLength(0);
    expect(await notificationsOf(blocked.id, 'RECRUIT_NUDGE')).toHaveLength(0);

    // 모임당 한 번
    expect((await call('POST', `/api/gatherings/${g.id}/helper/nudge`, { token: host.token })).status).toBe(409);
    const after = (await call('GET', `/api/gatherings/${g.id}/helper/nudge`, { token: host.token })).body;
    expect(after).toMatchObject({ canSend: false, alreadySent: true, sentCount: 2, reason: '이미 한 번 알렸어요.' });
  });

  it('더 모으기: 정원이 찼거나 모집이 끝나면 400', async () => {
    const host = await signupAndLogin();
    const g = await create(host.token, { maxParticipants: 1 });
    const mate = await signupAndLogin();
    await join(g.id, mate.token);
    const full = (await call('GET', `/api/gatherings/${g.id}/helper/nudge`, { token: host.token })).body;
    expect(full).toMatchObject({ canSend: false, reason: '정원이 다 찼어요.' });
    expect((await call('POST', `/api/gatherings/${g.id}/helper/nudge`, { token: host.token })).status).toBe(400);
    const g2 = await create(host.token);
    await setGatheringStatus(g2.id, 'SCHEDULED');
    expect((await call('POST', `/api/gatherings/${g2.id}/helper/nudge`, { token: host.token })).status).toBe(400);
  });

  it('묻기: 로그인, 질문 길이, 규칙 답(끝나는 시각·준비물), 모르면 모임장에게', async () => {
    const host = await signupAndLogin();
    const asker = await signupAndLogin();
    const g = await create(host.token);
    const ask = (question: unknown) => call('POST', `/api/gatherings/${g.id}/helper/ask`, { token: asker.token, body: { question } });
    expect((await call('POST', `/api/gatherings/${g.id}/helper/ask`, { body: { question: '끝나요?' } })).status).toBe(401);
    expect((await ask('끝')).status).toBe(400);
    expect((await ask('ㄱ'.repeat(201))).status).toBe(400);
    expect((await call('POST', '/api/gatherings/999999999/helper/ask', { token: asker.token, body: { question: '몇 시에 끝나요?' } })).status).toBe(404);

    const end = await ask('몇 시에 끝나요?');
    expect(end.status).toBe(200);
    const wd = '일월화수목금토'[new Date(Date.UTC(Y, 2, 27)).getUTCDay()];
    expect(end.body).toEqual({ answer: `끝나는 시각은 3월 27일(${wd}) 18:00이에요.`, source: 'RULE' });
    expect((await ask('준비물 뭐예요?')).body).toEqual({ answer: '준비 안내: 여분 배터리', source: 'RULE' });
    const none = (await ask('근처에 맛집 있어요?')).body;
    // 로컬·CI에는 GEMINI_API_KEY가 없으니 모른다고 답한다(지어내지 않음)
    expect(none.source === 'NONE' || none.source === 'AI').toBe(true);
    if (none.source === 'NONE') expect(none.answer).toBe('모임 정보에는 없어요. 모임장에게 물어봐 주세요.');
  });

  it('묻기: 10분 10번', async () => {
    const host = await signupAndLogin();
    const asker = await signupAndLogin();
    const g = await create(host.token);
    for (let i = 0; i < 10; i++) {
      expect((await call('POST', `/api/gatherings/${g.id}/helper/ask`, { token: asker.token, body: { question: '장소 어디예요?' } })).status).toBe(200);
    }
    expect((await call('POST', `/api/gatherings/${g.id}/helper/ask`, { token: asker.token, body: { question: '장소 어디예요?' } })).status).toBe(429);
  });

  it('신호: 참여자만 조금 늦어요(시작 하루쯤 전부터)·다음에도 갈래요(끝난 뒤), 한 번만, 이름은 모임장에게만', async () => {
    const host = await signupAndLogin({ name: '모임장' });
    const [mate, other, stranger] = await Promise.all([signupAndLogin({ name: '늦는사람' }), signupAndLogin({ name: '다른참여자' }), signupAndLogin()]);
    const g = await create(host.token, { maxParticipants: 5 });
    await join(g.id, mate.token);
    await join(g.id, other.token);
    const signal = (u: { token: string } | null, kind: string) => call('POST', `/api/gatherings/${g.id}/helper/signal`, { token: u?.token, body: { kind } });

    expect((await signal(null, 'LATE')).status).toBe(401);
    expect((await signal(stranger, 'LATE')).status).toBe(403);
    expect((await signal(host, 'LATE')).status).toBe(400);
    expect((await signal(mate, 'SOON')).status).toBe(400);
    // 시작이 먼 모임은 아직 못 보낸다
    expect((await signal(mate, 'LATE')).status).toBe(400);

    const kst = (h: number) => new Date(Date.now() + (9 + h) * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
    await setGatheringTimes(g.id, kst(5), kst(10));
    const r = await signal(mate, 'LATE');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ lateCount: 1, myLate: true, lateNames: [], nextCount: 0 });
    expect((await signal(mate, 'LATE')).status).toBe(200);
    const sent = await notificationsOf(host.id, 'HELPER_LATE');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ gathering_id: String(g.id), related_post_id: String(mate.id) });
    expect(sent[0].message).toContain("늦는사람님이 조금 늦는대요 · '성수 필름 산책'");

    expect((await call('GET', `/api/gatherings/${g.id}/helper/signals`)).status).toBe(401);
    expect((await call('GET', `/api/gatherings/${g.id}/helper/signals`, { token: host.token })).body)
      .toEqual({ lateCount: 1, nextCount: 0, lateNames: ['늦는사람'], nextNames: [], myLate: false, myNext: false });
    expect((await call('GET', `/api/gatherings/${g.id}/helper/signals`, { token: other.token })).body)
      .toMatchObject({ lateCount: 1, lateNames: [], myLate: false });

    // 다음에도 갈래요는 끝난 뒤에만
    expect((await signal(other, 'NEXT')).status).toBe(400);
    await setGatheringStatus(g.id, 'ENDED');
    expect((await signal(mate, 'LATE')).status).toBe(400);
    const n = await signal(other, 'NEXT');
    expect(n.status).toBe(200);
    expect(n.body).toMatchObject({ nextCount: 1, myNext: true, nextNames: [] });
    expect((await notificationsOf(host.id, 'HELPER_NEXT'))[0].message).toContain("다른참여자님이 다음 출사도 함께하고 싶대요");
    expect((await call('GET', `/api/gatherings/${g.id}/helper/signals`, { token: host.token })).body.nextNames).toEqual(['다른참여자']);
  });
  it('카톡·메일 문구: 로그인 필요, 상황에 맞는 종류·모임 링크, 잘못된 종류 400', async () => {
    const host = await signupAndLogin();
    const g = await create(host.token);
    expect((await call('POST', `/api/gatherings/${g.id}/helper/share`, { body: {} })).status).toBe(401);
    const r = await call('POST', `/api/gatherings/${g.id}/helper/share`, { token: host.token, body: {} });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ kind: 'RECRUIT', source: 'RULE', subject: '[성수 필름 산책] 출사 함께해요' });
    expect(r.body.kinds.map((k: { kind: string }) => k.kind)).toEqual(['RECRUIT', 'INFO']);
    expect(r.body.text).toContain('3월 27일');
    expect(r.body.text.endsWith(`/gatherings/${g.id}`)).toBe(true);
    const info = (await call('POST', `/api/gatherings/${g.id}/helper/share`, { token: host.token, body: { kind: 'INFO' } })).body;
    expect(info.kind).toBe('INFO');
    // 지금 못 쓰는 종류는 지금 맞는 것으로
    expect((await call('POST', `/api/gatherings/${g.id}/helper/share`, { token: host.token, body: { kind: 'WRAP' } })).body.kind).toBe('RECRUIT');
    expect((await call('POST', `/api/gatherings/${g.id}/helper/share`, { token: host.token, body: { kind: 'NOPE' } })).status).toBe(400);
    await setGatheringStatus(g.id, 'ENDED');
    const wrap = (await call('POST', `/api/gatherings/${g.id}/helper/share`, { token: host.token, body: {} })).body;
    expect(wrap.kind).toBe('WRAP');
    expect(wrap.text.endsWith(`/gatherings/${g.id}/album`)).toBe(true);
  });
});
