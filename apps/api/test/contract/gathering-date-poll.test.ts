import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, notificationsOf, setDatePollClosesAt, setGatheringStatus } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 다음 출사 날짜 투표(DESIGN_PROMPT_next-outing-date-vote.md) — 새 API에만 있는 동작. 마감 알림은 Rust 배치 명령으로.
afterAll(closeDb);

const RS_BIN = process.env.RS_BIN ?? fileURLToPath(new URL('../../../api-rs/target/release/happiness-api-rs', import.meta.url));
const runBatch = (job: string) => execFileSync(RS_BIN, ['batch', job], { stdio: 'pipe', timeout: 60000 });
/** 지금부터 h시간 뒤의 한국 시간 벽시계 값 */
const wall = (h: number) => new Date(Date.now() + (9 + h) * 3600000).toISOString().slice(0, 19);
const Y = new Date().getUTCFullYear() + 1;
const base = {
  location: '반포 한강공원', maxParticipants: 9,
  startDateTime: `${Y}-03-27T17:00:00`, endDateTime: `${Y}-03-27T20:00:00`, recruitmentEndDateTime: `${Y}-03-26T21:00:00`,
};
const create = async (token: string, body: Record<string, unknown> = {}) =>
  (await call('POST', '/api/gatherings', { token, body: { title: '한강 야경 출사', ...base, ...body } })).body;
const join = (id: number, token: string) => call('POST', `/api/gatherings/${id}/participation`, { token, body: { status: 'PARTICIPATING' } });

async function endedWithMembers(n: number) {
  const host = await signupAndLogin();
  const members = await Promise.all(Array.from({ length: n }, () => signupAndLogin()));
  const g = await create(host.token);
  for (const m of members) await join(g.id, m.token);
  await setGatheringStatus(g.id, 'ENDED');
  return { host, members, g };
}

describe.skipIf(IS_SPRING)('다음 출사 날짜 투표', () => {
  it('열기: 모임장·끝난 모임만, 후보 2~4개·마감 검사, 처음에만 참여자에게 알림', async () => {
    const { host, members, g } = await endedWithMembers(2);
    const stranger = await signupAndLogin();
    const url = `/api/gatherings/${g.id}/date-poll`;
    const opts = [wall(24 * 10), wall(24 * 17)];

    expect((await call('GET', url)).status).toBe(401);
    expect((await call('GET', url, { token: stranger.token })).status).toBe(403);
    const empty = (await call('GET', url, { token: host.token })).body;
    expect(empty).toMatchObject({ exists: false, canCreate: true, isCreator: true, options: [], askCount: 2 });
    expect((await call('GET', url, { token: members[0].token })).body).toMatchObject({ exists: false, canCreate: false, canVote: false });

    expect((await call('PUT', url, { token: members[0].token, body: { options: opts } })).status).toBe(403);
    expect((await call('PUT', url, { token: host.token, body: { options: [opts[0]] } })).status).toBe(400);
    expect((await call('PUT', url, { token: host.token, body: { options: opts, closesAt: wall(-1) } })).status).toBe(400);
    expect((await call('PUT', url, { token: host.token, body: { options: opts, closesAt: wall(24 * 12) } })).status).toBe(400);

    const ok = await call('PUT', url, { token: host.token, body: { options: [opts[1], opts[0]] } });
    expect(ok.status).toBe(200);
    expect(ok.body.exists).toBe(true);
    expect(ok.body.options.map((o: { startsAt: string }) => o.startsAt)).toEqual(opts);
    expect(ok.body.closed).toBe(false);
    for (const m of members) expect(await notificationsOf(m.id, 'DATE_POLL_OPEN')).toHaveLength(1);
    expect(await notificationsOf(host.id, 'DATE_POLL_OPEN')).toHaveLength(0);

    // 응답 전에는 고칠 수 있고 다시 알리지 않는다
    expect((await call('PUT', url, { token: host.token, body: { options: [...opts, wall(24 * 24)] } })).status).toBe(200);
    expect(await notificationsOf(members[0].id, 'DATE_POLL_OPEN')).toHaveLength(1);

    // 모집 중인 모임에서는 못 연다
    const live = await create(host.token);
    expect((await call('PUT', `/api/gatherings/${live.id}/date-poll`, { token: host.token, body: { options: opts } })).status).toBe(400);
  });

  it('응답: 참여자만, 후보마다 고쳐 쓰기, 수만 보이고, 응답 뒤엔 후보를 못 바꿈, 마감 뒤 400', async () => {
    const { host, members, g } = await endedWithMembers(3);
    const url = `/api/gatherings/${g.id}/date-poll`;
    const poll = (await call('PUT', url, { token: host.token, body: { options: [wall(24 * 10), wall(24 * 17)] } })).body;
    const [a, b] = poll.options.map((o: { id: number }) => o.id);
    const vote = (token: string, optionId: number, availability: string) => call('POST', `${url}/vote`, { token, body: { optionId, availability } });

    const stranger = await signupAndLogin();
    expect((await vote(stranger.token, a, 'AVAILABLE')).status).toBe(403);
    expect((await vote(members[0].token, a, 'MAYBE')).status).toBe(400);
    expect((await vote(members[0].token, 999999999, 'AVAILABLE')).status).toBe(404);

    await vote(members[0].token, a, 'UNAVAILABLE');
    const r = await vote(members[0].token, a, 'AVAILABLE');
    expect(r.status).toBe(200);
    await vote(members[0].token, b, 'AVAILABLE');
    await vote(members[1].token, b, 'AVAILABLE');
    const last = (await vote(members[2].token, b, 'UNAVAILABLE')).body;
    expect(last.options).toEqual([
      expect.objectContaining({ id: a, available: 1, unavailable: 0, mine: null }),
      expect.objectContaining({ id: b, available: 2, unavailable: 1, mine: 'UNAVAILABLE' }),
    ]);
    expect(last).toMatchObject({ respondedCount: 3, bestOptionId: b, canVote: true });
    expect(JSON.stringify(last)).not.toContain(String(members[0].id));

    expect((await call('PUT', url, { token: host.token, body: { options: [wall(24 * 11), wall(24 * 18)] } })).status).toBe(409);

    await setDatePollClosesAt(g.id, wall(-1));
    expect((await vote(members[0].token, a, 'UNAVAILABLE')).status).toBe(400);
    expect((await call('GET', url, { token: members[0].token })).body).toMatchObject({ closed: true, canVote: false });
  });

  it('마감 배치: 모임장에게 결과를 한 번, 이 날로 열기: 그 날 가능한 사람에게 먼저·한 번', async () => {
    const { host, members, g } = await endedWithMembers(3);
    const url = `/api/gatherings/${g.id}/date-poll`;
    const poll = (await call('PUT', url, { token: host.token, body: { options: [wall(24 * 10), wall(24 * 17)] } })).body;
    const [a, b] = poll.options.map((o: { id: number }) => o.id);
    const vote = (token: string, optionId: number, availability: string) => call('POST', `${url}/vote`, { token, body: { optionId, availability } });
    await vote(members[0].token, b, 'AVAILABLE');
    await vote(members[1].token, b, 'AVAILABLE');
    await vote(members[2].token, b, 'UNAVAILABLE');
    await vote(members[2].token, a, 'AVAILABLE');

    await setDatePollClosesAt(g.id, wall(-1));
    runBatch('gathering-reminders');
    runBatch('gathering-reminders');
    const closed = await notificationsOf(host.id, 'DATE_POLL_CLOSED');
    expect(closed).toHaveLength(1);
    expect(closed[0].message).toContain('2명으로 가장 많아요');

    const next = await create(host.token, { title: '한강 야경 출사 2회' });
    const other = await signupAndLogin();
    const othersGathering = await create(other.token);
    const open = (token: string, body: Record<string, unknown>) => call('POST', `${url}/open`, { token, body });
    expect((await open(members[0].token, { optionId: b, gatheringId: next.id })).status).toBe(403);
    expect((await open(host.token, { optionId: b, gatheringId: othersGathering.id })).status).toBe(403);
    expect((await open(host.token, { optionId: 999999999, gatheringId: next.id })).status).toBe(404);

    const r = await open(host.token, { optionId: b, gatheringId: next.id });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ notified: 2, gatheringId: next.id });
    expect((await notificationsOf(members[0].id, 'DATE_POLL_OPENED'))[0]).toMatchObject({ gathering_id: String(next.id), related_post_id: String(g.id) });
    expect(await notificationsOf(members[2].id, 'DATE_POLL_OPENED')).toHaveLength(0);
    expect((await call('GET', url, { token: host.token })).body.openedGatheringId).toBe(next.id);
    expect((await open(host.token, { optionId: b, gatheringId: next.id })).status).toBe(409);
  });
});
