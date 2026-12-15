import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, notificationsOf } from './db.js';
import { BASE, IS_SPRING, call, signupAndLogin } from './helpers.js';

// 공연·전시 모임 + 좌석 우선순위(PLANNING_gathering-performance-ticket.md) — 새 API에만 있는 동작.
afterAll(closeDb);

// 배치는 Rust 서버 바이너리의 batch 명령으로 돌린다(RS_BIN으로 바꿀 수 있음).
const RS_BIN = process.env.RS_BIN ?? fileURLToPath(new URL('../../../api-rs/target/release/happiness-api-rs', import.meta.url));
const runBatch = (job: string) => execFileSync(RS_BIN, ['batch', job], { stdio: 'pipe', timeout: 60000 });
/** 지금부터 h시간 뒤의 한국 시간 벽시계 값 */
const wall = (h: number) => new Date(Date.now() + (9 + h) * 3600000).toISOString().slice(0, 19);
const Y = new Date().getUTCFullYear() + 1;
const base = { location: '고척돔', maxParticipants: 5, startDateTime: `${Y}-12-20T18:00:00`, endDateTime: `${Y}-12-20T21:00:00`, recruitmentEndDateTime: `${Y}-12-19T18:00:00` };

async function createPerf(token: string, body: Record<string, unknown> = {}) {
  return call('POST', '/api/gatherings', { token, body: {
    title: '연말 공연', ...base, category: 'PERFORMANCE', ticketVendor: '멜론티켓', ticketUrl: 'https://ticket.melon.com/x',
    ticketPhases: [{ name: '일반 예매', opensAt: `${Y}-12-05T20:00:00` }, { name: '선예매', opensAt: `${Y}-12-04T20:00:00` }], ...body,
  } });
}
const join = (id: number, token: string) => call('POST', `/api/gatherings/${id}/participation`, { token, body: { status: 'PARTICIPATING' } });

describe.skipIf(IS_SPRING)('공연·전시 모임 예매 도우미', () => {
  it('만들기: 종류·예매처·단계(오픈 순 정렬), 출사는 기본값', async () => {
    const host = await signupAndLogin();
    const g = (await createPerf(host.token)).body;
    expect(g.category).toBe('PERFORMANCE');
    expect(g.ticketVendor).toBe('멜론티켓');
    expect(g.ticketPhases.map((p: { name: string }) => p.name)).toEqual(['선예매', '일반 예매']);
    const o = (await call('POST', '/api/gatherings', { token: host.token, body: { title: '출사', ...base, ticketVendor: '무시' } })).body;
    expect(o.category).toBe('OUTING');
    expect(o.ticketVendor).toBeNull();
    expect(o.ticketPhases).toEqual([]);
    expect((await call('GET', `/api/gatherings/${o.id}/ticket`)).status).toBe(404);
  });

  it('검증: 종류·링크·단계 수·오픈 시각은 시작 전', async () => {
    const host = await signupAndLogin();
    expect((await createPerf(host.token, { category: 'CONCERT' })).status).toBe(400);
    expect((await createPerf(host.token, { ticketUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await createPerf(host.token, { ticketPhases: [{ name: '늦음', opensAt: `${Y}-12-21T10:00:00` }] })).status).toBe(400);
    const five = Array.from({ length: 5 }, (_, i) => ({ name: `단계${i}`, opensAt: `${Y}-12-0${i + 1}T10:00:00` }));
    expect((await createPerf(host.token, { ticketPhases: five })).status).toBe(400);
  });

  it('수정: 단계를 보내면 교체, 안 보내면 유지, 출사로 바꾸면 예매 정보 지움', async () => {
    const host = await signupAndLogin();
    const g = (await createPerf(host.token)).body;
    const kept = (await call('PUT', `/api/gatherings/${g.id}`, { token: host.token, body: { title: '바뀐 제목' } })).body;
    expect(kept.ticketPhases).toHaveLength(2);
    const replaced = (await call('PUT', `/api/gatherings/${g.id}`, { token: host.token, body: { ticketPhases: [{ name: '추가 오픈', opensAt: `${Y}-12-10T14:00:00` }] } })).body;
    expect(replaced.ticketPhases.map((p: { name: string }) => p.name)).toEqual(['추가 오픈']);
    expect((await call('PUT', `/api/gatherings/${g.id}`, { token: host.token, body: { startDateTime: `${Y}-12-09T18:00:00`, endDateTime: `${Y}-12-09T21:00:00` } })).status).toBe(400);
    const outing = (await call('PUT', `/api/gatherings/${g.id}`, { token: host.token, body: { category: 'OUTING' } })).body;
    expect(outing.category).toBe('OUTING');
    expect(outing.ticketPhases).toEqual([]);
  });

  it('좌석 우선순위: 참여자만 저장, 구역 수요는 공유한 1순위만·원문 없음, 예매 수', async () => {
    const host = await signupAndLogin();
    const [a, b, stranger] = [await signupAndLogin(), await signupAndLogin(), await signupAndLogin()];
    const g = (await createPerf(host.token)).body;
    await join(g.id, a.token);
    await join(g.id, b.token);
    const plan = { viewMode: 'SEATED', items: [{ zone: '플로어 A구역', note: '통로 쪽' }, { zone: '', note: '' }, { zone: '1층 R석', note: null }], togetherCount: 2, shared: true };
    expect((await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: stranger.token, body: plan })).status).toBe(403);
    expect((await call('PUT', `/api/gatherings/${g.id}/seat-plan`)).status).toBe(401);
    const saved = (await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: a.token, body: plan })).body;
    expect(saved.items).toEqual([{ zone: '플로어 A구역', note: '통로 쪽' }, { zone: '1층 R석', note: null }]);
    expect(saved.togetherCount).toBe(2);
    // 보낸 필드만 바뀐다
    const booked = (await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: a.token, body: { booked: true } })).body;
    expect(booked.items).toHaveLength(2);
    expect(booked.booked).toBe(true);
    await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: b.token, body: { items: [{ zone: '플로어 A구역' }], shared: true } });
    await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: host.token, body: { items: [{ zone: '2층 S석' }], shared: false } });
    expect((await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: b.token, body: { togetherCount: 11 } })).status).toBe(400);
    expect((await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: b.token, body: { viewMode: 'VIP' } })).status).toBe(400);

    const pub = (await call('GET', `/api/gatherings/${g.id}/ticket`)).body;
    expect(pub.zoneDemand).toEqual([{ zone: '플로어 A구역', count: 2 }]);
    expect(pub.bookedCount).toBe(1);
    expect(pub.participantCount).toBe(2);
    expect(pub.myPlan).toBeNull();
    expect(pub.canPlan).toBe(false);
    expect(JSON.stringify(pub)).not.toContain('통로 쪽');
    expect(pub.serverNow).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    expect(pub.nextPhaseId).toBe(pub.phases[0].id);
    const mine = (await call('GET', `/api/gatherings/${g.id}/ticket`, { token: a.token })).body;
    expect(mine.canPlan).toBe(true);
    expect(mine.myPlan.items[0].note).toBe('통로 쪽');
    const strangerView = (await call('GET', `/api/gatherings/${g.id}/ticket`, { token: stranger.token })).body;
    expect(strangerView.myPlan).toBeNull();
  });

  it('오픈 알림 배치: 단계별 1시간 전·곧, 참여·대기자와 만든 사람, 다시 돌려도 중복 없음', async () => {
    const host = await signupAndLogin();
    const a = await signupAndLogin();
    const g = (await createPerf(host.token, {
      title: '오픈 알림 공연', startDateTime: wall(48), endDateTime: wall(50), recruitmentEndDateTime: wall(30),
      ticketPhases: [{ name: '선예매', opensAt: wall(0.5) }, { name: '일반 예매', opensAt: wall(0.1) }],
    })).body;
    await join(g.id, a.token);
    runBatch('gathering-reminders');
    runBatch('gathering-reminders');
    const hour = await notificationsOf(a.id, 'TICKET_OPEN_HOUR');
    const soon = await notificationsOf(a.id, 'TICKET_OPEN_SOON');
    expect(hour.filter((n) => n.gathering_id === String(g.id))).toHaveLength(1);
    expect(soon.filter((n) => n.gathering_id === String(g.id))).toHaveLength(1);
    expect(hour[0].message).toContain("'오픈 알림 공연' 선예매 예매가 1시간 안에");
    expect(soon[0].related_post_id).toBe(String(g.ticketPhases[0].id));
    expect((await notificationsOf(host.id, 'TICKET_OPEN_SOON')).filter((n) => n.gathering_id === String(g.id))).toHaveLength(1);
  });

  it('오픈 알림 시점: 기본 셋 다, 고른 시점만 발송, 끄면 안 감, 우선순위 메모는 그대로', async () => {
    const host = await signupAndLogin();
    const [a, b] = [await signupAndLogin(), await signupAndLogin()];
    const g = (await createPerf(host.token, {
      title: '알림 시점 공연', startDateTime: wall(48), endDateTime: wall(50), recruitmentEndDateTime: wall(30),
      ticketPhases: [{ name: '선예매', opensAt: wall(0.5) }],
    })).body;
    await join(g.id, a.token);
    await join(g.id, b.token);
    const before = (await call('GET', `/api/gatherings/${g.id}/ticket`, { token: a.token })).body;
    expect(before.myPlan.alerts).toEqual(['DAY', 'HOUR', 'SOON']);
    await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: a.token, body: { items: [{ zone: '플로어' }] } });
    const off = (await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: a.token, body: { alerts: [] } })).body;
    expect(off.alerts).toEqual([]);
    expect(off.items).toEqual([{ zone: '플로어', note: null }]);
    const soonOnly = (await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: b.token, body: { alerts: ['SOON'] } })).body;
    expect(soonOnly.alerts).toEqual(['SOON']);
    expect((await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: b.token, body: { alerts: ['WEEK'] } })).status).toBe(400);
    // 우선순위를 다시 저장해도 알림 설정은 유지
    const again = (await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: a.token, body: { items: [{ zone: '1층' }] } })).body;
    expect(again.alerts).toEqual([]);
    runBatch('gathering-reminders');
    const ofG = (rows: { gathering_id: string }[]) => rows.filter((n) => n.gathering_id === String(g.id));
    expect(ofG(await notificationsOf(a.id, 'TICKET_OPEN_HOUR'))).toHaveLength(0);
    expect(ofG(await notificationsOf(b.id, 'TICKET_OPEN_HOUR'))).toHaveLength(0);
    expect(ofG(await notificationsOf(host.id, 'TICKET_OPEN_HOUR'))).toHaveLength(1);
    // 구역 수요는 새 저장 형식에서도 읽힌다
    await call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: a.token, body: { shared: true } });
    expect((await call('GET', `/api/gatherings/${g.id}/ticket`)).body.zoneDemand).toEqual([{ zone: '1층', count: 1 }]);
  });

  it('준비 체크리스트·예매 결과: 참여자만, 결과는 예매했어요와 맞춤, 이름·구역은 공유한 사람만', async () => {
    const host = await signupAndLogin();
    const [a, b, stranger] = [await signupAndLogin(), await signupAndLogin(), await signupAndLogin()];
    const g = (await createPerf(host.token)).body;
    await join(g.id, a.token);
    await join(g.id, b.token);
    const put = (t: string, body: unknown) => call('PUT', `/api/gatherings/${g.id}/seat-plan`, { token: t, body });
    expect((await put(stranger.token, { checklist: ['LOGIN'] })).status).toBe(403);
    expect((await put(a.token, { checklist: ['HACK'] })).status).toBe(400);
    const ck = (await put(a.token, { checklist: ['PAYMENT', 'LOGIN'], items: [{ zone: '플로어' }] })).body;
    expect(ck.checklist).toEqual(['LOGIN', 'PAYMENT']);
    expect(ck.result).toBeNull();
    expect((await put(a.token, { result: { state: 'MAYBE' } })).status).toBe(400);
    expect((await put(a.token, { result: { state: 'GOT', count: 11 } })).status).toBe(400);
    const got = (await put(a.token, { result: { state: 'got', zone: '플로어 A구역 <b>', count: 2 }, shared: true })).body;
    expect(got.result).toEqual({ state: 'GOT', zone: '플로어 A구역', count: 2 });
    expect(got.booked).toBe(true);
    expect(got.checklist).toEqual(['LOGIN', 'PAYMENT']);
    expect(got.items).toEqual([{ zone: '플로어', note: null }]);
    // 실패는 구역·매수를 버린다, 공유 안 한 사람은 이름이 안 나간다
    const failed = (await put(b.token, { result: { state: 'FAILED', zone: '무시', count: 3 } })).body;
    expect(failed.result).toEqual({ state: 'FAILED', zone: null, count: null });
    expect(failed.booked).toBe(false);
    await put(host.token, { result: { state: 'WAITING' }, shared: true });

    const pub = (await call('GET', `/api/gatherings/${g.id}/ticket`)).body;
    expect(pub.resultCounts).toEqual({ got: 1, failed: 1, waiting: 1 });
    expect(pub.bookedCount).toBe(1);
    expect(pub.results.map((r: { state: string }) => r.state)).toEqual(['GOT', 'WAITING']);
    expect(pub.results[0]).toMatchObject({ zone: '플로어 A구역', count: 2, mine: false });
    expect(typeof pub.results[0].name).toBe('string');
    const mine = (await call('GET', `/api/gatherings/${g.id}/ticket`, { token: a.token })).body;
    expect(mine.results[0].mine).toBe(true);
    // 아직으로 되돌리기
    const cleared = (await put(a.token, { result: null })).body;
    expect(cleared.result).toBeNull();
    expect(cleared.booked).toBe(false);
    // 회차·가격대 메모(P1) — 다른 칸은 그대로, 40자 초과 400, null = 지우기
    expect((await put(a.token, { round: 'x'.repeat(41) })).status).toBe(400);
    const memo = (await put(a.token, { round: ' 12/20 토 18시 ', price: 'R석 15만원까지' })).body;
    expect(memo).toMatchObject({ round: '12/20 토 18시', price: 'R석 15만원까지', checklist: ['LOGIN', 'PAYMENT'] });
    expect(memo.items).toEqual([{ zone: '플로어', note: null }]);
    expect((await put(a.token, { price: null })).body).toMatchObject({ round: '12/20 토 18시', price: null });
    expect(JSON.stringify((await call('GET', `/api/gatherings/${g.id}/ticket`)).body)).not.toContain('12/20');
    expect((await call('GET', `/api/gatherings/${g.id}/ticket`)).body.resultCounts.got).toBe(0);
  });

  it('예매처 시각: 공개, 허용 목록 밖이면 묻지 않음, 출사 모임은 404', async () => {
    const host = await signupAndLogin();
    const g = (await createPerf(host.token, { ticketUrl: 'https://example.com/ticket' })).body;
    const r = await call('GET', `/api/gatherings/${g.id}/ticket/vendor-time`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ available: false, host: null, offsetMs: null });
    const m = (await createPerf(host.token)).body;
    const mv = (await call('GET', `/api/gatherings/${m.id}/ticket/vendor-time`)).body;
    expect(mv.host).toBe('ticket.melon.com');
    expect(typeof mv.available).toBe('boolean');
    const o = (await call('POST', '/api/gatherings', { token: host.token, body: { title: '출사', ...base } })).body;
    expect((await call('GET', `/api/gatherings/${o.id}/ticket/vendor-time`)).status).toBe(404);
  });

  it('예매 오픈 .ics: 공개, 10분 전 알림, 없는 단계 404', async () => {
    const host = await signupAndLogin();
    const g = (await createPerf(host.token)).body;
    const res = await fetch(`${BASE}/api/calendar/event/ticket/${g.ticketPhases[0].id}.ics`);
    expect(res.status).toBe(200);
    const ics = await res.text();
    expect(ics).toContain('UID:ticket-');
    expect(ics).toContain('선예매 예매 오픈');
    expect(ics).toContain(`DTSTART;TZID=Asia/Seoul:${Y}1204T200000`);
    expect(ics).toContain('TRIGGER:-PT10M');
    expect((await call('GET', '/api/calendar/event/ticket/999999999.ics')).status).toBe(404);
  });

  it('예매 매니저: 다시 알리기는 만든 사람만, 안 정한 참여자에게만, 6시간에 한 번', async () => {
    const host = await signupAndLogin();
    const a = await signupAndLogin();
    const b = await signupAndLogin();
    const id = (await createPerf(host.token)).body.id;
    await join(id, a.token); await join(id, b.token);
    await call('PUT', `/api/gatherings/${id}/seat-plan`, { token: a.token, body: { viewMode: 'SEATED', items: [{ zone: 'A구역' }] } });
    const sum = (await call('GET', `/api/gatherings/${id}/ticket`, { token: host.token })).body;
    expect(sum.canNudge).toBe(true);
    expect(sum.memberCount).toBeGreaterThanOrEqual(3);
    expect((await call('POST', `/api/gatherings/${id}/ticket/nudge`, { token: a.token, body: { kind: 'PLAN' } })).status).toBe(403);
    const r = await call('POST', `/api/gatherings/${id}/ticket/nudge`, { token: host.token, body: { kind: 'PLAN' } });
    expect(r.status).toBe(200);
    expect(r.body.sent).toBeGreaterThanOrEqual(1);
    expect((await notificationsOf(b.id, 'TICKET_PLAN_NUDGE')).length).toBe(1);
    expect((await notificationsOf(a.id, 'TICKET_PLAN_NUDGE')).length).toBe(0);
    expect((await call('POST', `/api/gatherings/${id}/ticket/nudge`, { token: host.token, body: { kind: 'PLAN' } })).status).toBe(429);
    expect((await call('POST', `/api/gatherings/${id}/ticket/nudge`, { token: host.token, body: { kind: 'NOPE' } })).status).toBe(400);
  });

  it('공지 읽기: 로그인 필요, 빈 요청 400, 글만으로 읽기(키 없으면 BASIC), http 링크는 칸에 안 넣음', async () => {
    const u = await signupAndLogin();
    const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); return f; };
    const post = (token: string | undefined, f: FormData) => fetch(`${BASE}/api/gatherings/ticket-notice`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: f });
    expect((await post(undefined, form({ text: '공연' }))).status).toBe(401);
    expect((await post(u.token, form({ text: '' }))).status).toBe(400);
    const r = await post(u.token, form({ text: `공연일시: ${Y}년 12월 27일 오후 6시\n일반 예매: ${Y}년 12월 11일 20:00\n예매처: 멜론티켓`, url: 'http://169.254.169.254/x' }));
    expect(r.status).toBe(200);
    const n = (await r.json()) as { startDateTime: string; phases: { opensAt: string }[]; ticketUrl: string };
    expect(n.startDateTime).toBe(`${Y}-12-27T18:00`);
    expect(n.phases[0].opensAt).toBe(`${Y}-12-11T20:00`);
    expect(n.ticketUrl).toBe('');
  });
});
