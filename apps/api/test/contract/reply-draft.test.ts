import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from './db.js';
import { call, signupAndLogin } from './helpers.js';

afterAll(closeDb);

const pubIp = () => ({ 'X-Forwarded-For': `8.${rnd()}.${rnd()}.${rnd()}` });
const rnd = () => Math.floor(Math.random() * 250) + 1;
/** 오늘부터 n일 뒤 (한국 시간 달력) */
const day = (n: number) => new Date(Date.now() + 9 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const korean = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일(`;

async function photographer() {
  const me = await signupAndLogin();
  const saved = await call('PUT', '/api/booking/availability-settings', {
    token: me.token, body: { weekdays: '1,2,3,4,5,6,7', timeSlots: '10:00,14:00', bufferHours: 0, bookingNote: '', active: true },
  });
  expect(saved.status).toBeLessThan(300);
  const profile = (await call('GET', `/api/auth/member/${me.id}`, { token: me.token })).body.data.profileName;
  return { ...me, profile };
}
const inquire = async (id: number, body: object) =>
  (await call('POST', '/api/inquiry', { headers: pubIp(), body: { receiverMemberId: id, senderName: '지수', senderEmail: 'jisu@test.com', message: '안녕하세요', ...body } })).body.id;
const book = async (profile: string, body: object) =>
  (await call('POST', `/api/booking/${profile}`, { headers: pubIp(), body: { shootTime: '10:00', shootType: 'PROFILE', clientName: '서연', clientPhone: '010-1234-5678', ...body } })).body;

describe('핀 답장 초안', () => {
  it('문의 — 찬 날은 거절하고 실제로 빈 날·맞는 가격·질문 칸·예약 주소를 넣는다. 아무것도 바꾸지 않는다', async () => {
    const me = await photographer();
    const [want, near] = [day(30), day(31)];
    for (const shootTime of ['10:00', '14:00']) await book(me.profile, { shootDate: want, shootTime });
    for (const p of [{ name: '프로필 베이직', price: 600000 }, { name: '웨딩 본식', price: 500000 }]) {
      expect((await call('POST', '/api/pricing', { token: me.token, body: { ...p, active: true } })).status).toBeLessThan(300);
    }
    const id = await inquire(me.id, { shootType: '인물/프로필', shootDate: want, budget: '70만 원', message: '프로필 찍고 싶어요. 원본 파일도 받을 수 있나요?' });

    const r = await call('GET', `/api/inquiry/${id}/reply-draft`, { token: me.token });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['body', 'facts', 'kind', 'kinds', 'subject', 'to']);
    expect(r.body).toMatchObject({ to: 'jisu@test.com', kind: null, kinds: [] });
    expect(r.body.body).toContain(`아쉽지만 ${korean(want)}`);
    expect(r.body.body).toContain(korean(near));
    expect(r.body.body).toContain('프로필 베이직(60만 원부터)');
    expect(r.body.body).not.toContain('웨딩');
    expect(r.body.body).toContain('- 원본 파일: [답을 적어 주세요]');
    expect(r.body.body).toContain(`/booking/${me.profile}?shootType=PROFILE`);
    expect(r.body.facts.map((f: any) => f.label)).toEqual(['날짜', '비용', '질문']);
    // 초안을 본 것만으로 읽음이 되지 않는다
    expect((await call('GET', `/api/inquiry/inbox?memberId=${me.id}`, { token: me.token })).body[0].isRead).toBe(false);
  });

  it('가용 시간을 정한 적이 없으면 비어 있다고 말하지 않는다', async () => {
    const me = await signupAndLogin();
    const id = await inquire(me.id, { shootDate: day(20) });
    const { body } = await call('GET', `/api/inquiry/${id}/reply-draft`, { token: me.token });
    expect(body.body).toContain('[촬영할 수 있는지 적어 주세요]');
    expect(body.body).not.toContain('비어 있어요');
  });

  it('예약 — 확정 전에는 확정 안내를 만들지 않고, 확정하면 확정 안내만', async () => {
    const me = await photographer();
    const b = await book(me.profile, { shootDate: day(40) });
    const path = `/api/booking/${b.id}/reply-draft`;
    const first = await call('GET', path, { token: me.token });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ to: null, kind: 'OTHER_DATE', kinds: [{ key: 'OTHER_DATE', label: '다른 날 제안' }, { key: 'DECLINE', label: '거절 인사' }] });
    expect(first.body.body).not.toContain('확정');
    expect((await call('GET', `${path}?kind=DECLINE`, { token: me.token })).body.kind).toBe('DECLINE');
    for (const kind of ['CONFIRMED', 'x']) expect((await call('GET', `${path}?kind=${kind}`, { token: me.token })).status).toBe(400);

    await call('PUT', `/api/booking/${b.id}/confirm`, { token: me.token });
    const done = await call('GET', path, { token: me.token });
    expect(done.body).toMatchObject({ kind: 'CONFIRMED', kinds: [{ key: 'CONFIRMED', label: '확정 안내' }] });
    expect(done.body.body).toContain('10:00 프로필 촬영 예약이 확정됐어요.');

    await call('PUT', `/api/booking/${b.id}/cancel`, { token: me.token });
    expect((await call('GET', path, { token: me.token })).status).toBe(400);
  });

  it('비로그인 401, 남의 문의·예약은 없는 것과 같은 404', async () => {
    const me = await photographer();
    const other = await signupAndLogin();
    const id = await inquire(me.id, {});
    const b = await book(me.profile, { shootDate: day(41) });
    for (const p of [`/api/inquiry/${id}/reply-draft`, `/api/booking/${b.id}/reply-draft`]) {
      expect((await call('GET', p)).status).toBe(401);
      const theirs = await call('GET', p, { token: other.token });
      expect(theirs.status).toBe(404);
      const none = await call('GET', p.replace(/\d+/, '999999999'), { token: other.token });
      expect(none.status).toBe(404);
      expect(theirs.body.message).toBe(none.body.message);
    }
  });
});
