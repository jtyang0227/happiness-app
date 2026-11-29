import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from './db.js';
import { BASE, IS_SPRING, call, signupAndLogin } from './helpers.js';

// 일정 관리 + 캘린더에 추가(PLANNING_schedule-calendar-sync.md) — 새 API에만 있는 경로
afterAll(closeDb);

const Y = new Date().getUTCFullYear() + 1;
const r = () => Math.floor(Math.random() * 200) + 20;
const pubIp = () => ({ 'X-Forwarded-For': `8.${r()}.${r()}.${r()}` });
/** 다음 해 3월의 첫 수요일(예약 기본 가능 요일 월~금) */
const wed = (() => { for (let d = 1; ; d++) if (new Date(Date.UTC(Y, 2, d)).getUTCDay() === 3) return `${Y}-03-${String(d).padStart(2, '0')}`; })();

async function raw(path: string, token?: string) {
  const res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, type: res.headers.get('content-type') ?? '', disposition: res.headers.get('content-disposition') ?? '', text: await res.text() };
}

describe.skipIf(IS_SPRING)('일정 관리·캘린더 내보내기', () => {
  it('내 일정: 참여한 모집 중 출사·내가 연 출사·확정 예약·확정 약속을 시작순으로, 남의 것·미확정은 빠짐', async () => {
    const me = await signupAndLogin();
    const host = await signupAndLogin();
    const friend = await signupAndLogin();
    const joined = (await call('POST', '/api/gatherings', { token: host.token, body: { title: '새벽 한강', location: '반포 한강공원', maxParticipants: 5, preparationNote: '삼각대',
      startDateTime: `${Y}-03-01T05:30:00`, endDateTime: `${Y}-03-01T08:00:00`, recruitmentEndDateTime: `${Y}-02-27T18:00:00` } })).body;
    expect((await call('POST', `/api/gatherings/${joined.id}/participation`, { token: me.token, body: { status: 'PARTICIPATING' } })).status).toBe(200);
    const mine = (await call('POST', '/api/gatherings', { token: me.token, body: { title: '내 출사', location: '서울숲', maxParticipants: 3,
      startDateTime: `${Y}-04-10T14:00:00`, endDateTime: `${Y}-04-10T16:00:00`, recruitmentEndDateTime: `${Y}-04-09T18:00:00` } })).body;
    await call('POST', '/api/gatherings', { token: host.token, body: { title: '안 간 출사', location: '어딘가', maxParticipants: 3,
      startDateTime: `${Y}-03-05T10:00:00`, endDateTime: `${Y}-03-05T12:00:00`, recruitmentEndDateTime: `${Y}-03-04T18:00:00` } });

    const b1 = (await call('POST', `/api/booking/${me.profileName}`, { body: { shootDate: wed, shootTime: '10:00', shootType: 'PROFILE', clientName: '김고객' }, headers: pubIp() })).body;
    await call('POST', `/api/booking/${me.profileName}`, { body: { shootDate: wed, shootTime: '14:00', clientName: '미확정' }, headers: pubIp() });
    expect((await call('PUT', `/api/booking/${b1.id}/confirm`, { token: me.token })).status).toBe(200);

    const meet = (await call('POST', '/api/meets', { token: friend.token, body: { receiverId: me.id, proposedDates: [`${Y}-05-02`], locationName: '성수' } })).body;
    await call('POST', `/api/meets/${meet.id}/availability`, { token: me.token, body: { dates: [`${Y}-05-02`], times: [] } });
    expect((await call('PUT', `/api/meets/${meet.id}/confirm`, { token: friend.token, body: { date: `${Y}-05-02` } })).status).toBe(204);

    const res = await call('GET', `/api/calendar/my?from=${Y}-01-01`, { token: me.token });
    expect(res.status).toBe(200);
    expect(res.body.map((e: any) => e.id)).toEqual([`gathering-${joined.id}`, `booking-${b1.id}`, `gathering-${mine.id}`, `meet-${meet.id}`]);
    const [g, b, h, m] = res.body;
    expect(g).toMatchObject({ type: 'gathering', title: '📷 새벽 한강', start: `${Y}-03-01T05:30:00`, end: `${Y}-03-01T08:00:00`, allDay: false,
      location: '반포 한강공원', description: '준비물: 삼각대', status: 'RECRUITING', role: 'PARTICIPANT', path: `/gatherings/${joined.id}` });
    expect(b).toMatchObject({ type: 'booking', title: '김고객 촬영 (프로필)', start: `${wed}T10:00:00`, end: `${wed}T11:00:00`, role: 'PHOTOGRAPHER' });
    expect(h).toMatchObject({ role: 'HOST' });
    expect(m).toMatchObject({ type: 'meet', allDay: true, start: `${Y}-05-02T00:00:00`, location: '성수', role: 'RECEIVER' });
    expect(m.title).toContain('님과 촬영 약속');

    expect((await call('GET', '/api/calendar/my?from=2026-02-30', { token: me.token })).status).toBe(400);
    expect((await call('GET', '/api/calendar/my')).status).toBe(401);

    // .ics 전체
    const ics = await raw(`/api/calendar/my.ics?from=${Y}-01-01`, me.token);
    expect(ics.status).toBe(200);
    expect(ics.type).toContain('text/calendar');
    expect(ics.disposition).toContain('happiness-schedule.ics');
    expect(ics.text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.text.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(ics.text).toContain(`DTSTART;TZID=Asia/Seoul:${Y}0301T053000`);
    expect(ics.text).toContain(`DTSTART;VALUE=DATE:${Y}0502`);
    expect(ics.text).toContain(`UID:gathering-${joined.id}@happiness.io.kr`);
    expect(ics.text).toContain('TRIGGER:-PT60M');
    for (const line of ics.text.split('\r\n')) expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    expect((await raw('/api/calendar/my.ics')).status).toBe(401);

    // 일정 하나: 출사는 공개, 예약·약속은 본인만(남은 404, 비로그인 401)
    const one = await raw(`/api/calendar/event/gathering/${joined.id}.ics`);
    expect(one.status).toBe(200);
    expect(one.text).toContain('SUMMARY:📷 새벽 한강');
    expect((await raw(`/api/calendar/event/booking/${b1.id}.ics`, me.token)).status).toBe(200);
    expect((await raw(`/api/calendar/event/booking/${b1.id}.ics`, host.token)).status).toBe(404);
    expect((await raw(`/api/calendar/event/booking/${b1.id}.ics`)).status).toBe(401);
    expect((await raw(`/api/calendar/event/meet/${meet.id}.ics`, friend.token)).status).toBe(200);
    expect((await raw(`/api/calendar/event/meet/${meet.id}.ics`, host.token)).status).toBe(404);
    expect((await raw('/api/calendar/event/gathering/999999999.ics')).status).toBe(404);
    expect((await raw(`/api/calendar/event/series/${joined.id}.ics`, me.token)).status).toBe(404);
  });

  it('구독 주소: 만들기 → 피드(.ics) → 다시 만들면 이전 주소 끊김 → 끊기, 남의 상태엔 영향 없음', async () => {
    const me = await signupAndLogin();
    const host = await signupAndLogin();
    const g = (await call('POST', '/api/gatherings', { token: host.token, body: { title: '구독 출사', location: '남산', maxParticipants: 5,
      startDateTime: `${Y}-06-01T10:00:00`, endDateTime: `${Y}-06-01T12:00:00`, recruitmentEndDateTime: `${Y}-05-30T18:00:00` } })).body;
    await call('POST', `/api/gatherings/${g.id}/participation`, { token: me.token, body: { status: 'PARTICIPATING' } });

    expect((await call('GET', '/api/calendar/feed', { token: me.token })).body).toEqual({ active: false, createdAt: null, lastUsedAt: null });
    expect((await call('POST', '/api/calendar/feed')).status).toBe(401);
    const first = (await call('POST', '/api/calendar/feed', { token: me.token })).body;
    expect(first.url).toMatch(/\/api\/calendar\/feed\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(first.webcalUrl).toBe(first.url.replace(/^https?:/, 'webcal:'));
    const path = new URL(first.url).pathname;

    const feed = await raw(path);
    expect(feed.status).toBe(200);
    expect(feed.type).toContain('text/calendar');
    expect(feed.disposition).toContain('inline');
    expect(feed.text).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(feed.text).toContain(`UID:gathering-${g.id}@happiness.io.kr`);
    const st = (await call('GET', '/api/calendar/feed', { token: me.token })).body;
    expect(st.active).toBe(true);
    expect(st.lastUsedAt).not.toBeNull();

    const second = (await call('POST', '/api/calendar/feed', { token: me.token })).body;
    expect(second.url).not.toBe(first.url);
    expect((await raw(path)).status).toBe(404);
    expect((await raw(new URL(second.url).pathname)).status).toBe(200);
    expect((await call('GET', '/api/calendar/feed', { token: host.token })).body.active).toBe(false);

    expect((await call('DELETE', '/api/calendar/feed', { token: me.token })).status).toBe(204);
    expect((await raw(new URL(second.url).pathname)).status).toBe(404);
    expect((await raw('/api/calendar/feed/not-a-token.ics')).status).toBe(404);
    expect((await call('GET', '/api/calendar/feed', { token: me.token })).body.active).toBe(false);
  });
});
