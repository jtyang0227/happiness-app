import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, notificationsOf } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 출사 뒤 사진·태그 정리(A안) — Rust API에만 있는 경로.
afterAll(closeDb);

const Y = new Date().getUTCFullYear() + 1;

describe.skipIf(IS_SPRING)('출사 사진·태그 정리', () => {
  it('올린 사람이 누가 나왔나 고르고 → 표시된 사람이 허락 → 남은 꾸러미 정보', async () => {
    const host = await signupAndLogin({ instagramId: '@host_film' });
    const a = await signupAndLogin({ instagramId: 'a.snap' });
    const b = await signupAndLogin();
    const out = await signupAndLogin();
    const g = (await call('POST', '/api/gatherings', { token: host.token, body: {
      title: '성수 야경 출사', location: '서울 성동구 성수동', maxParticipants: 5,
      startDateTime: `${Y}-01-10T18:00:00`, endDateTime: `${Y}-01-10T21:00:00`, recruitmentEndDateTime: `${Y}-01-09T18:00:00`,
    } })).body;
    for (const u of [a, b]) await call('POST', `/api/gatherings/${g.id}/participation`, { token: u.token, body: { status: 'PARTICIPATING' } });
    const url = `/api/gatherings/${g.id}/photo-credits`;

    expect((await call('GET', url)).status).toBe(401);
    expect((await call('GET', url, { token: out.token })).status).toBe(403);
    const first = (await call('GET', url, { token: a.token })).body;
    expect(first.participants.map((p: any) => p.memberId)).toEqual([host.id, a.id, b.id]);
    expect(first.participants[0].instagramId).toBe('host_film');
    expect(first.myPhotos).toEqual([]);

    await call('POST', `/api/gatherings/${g.id}/start`, { token: host.token });
    const post = (await call('POST', `/api/gatherings/${g.id}/posts`, { token: a.token, body: {
      content: '현장', photos: [{ imageUrl: 'https://example.com/1.jpg', sortOrder: 0 }, { imageUrl: 'https://example.com/2.jpg', sortOrder: 1 }],
    } })).body;
    const [p1, p2] = post.photos.map((p: any) => p.id);

    // 남의 사진·참여자 아닌 사람·잘못된 값
    expect((await call('PUT', `${url}/photos/${p1}`, { token: b.token, body: { memberIds: [b.id] } })).status).toBe(404);
    expect((await call('PUT', `${url}/photos/${p1}`, { token: a.token, body: { memberIds: [out.id] } })).status).toBe(400);
    expect((await call('PUT', `${url}/photos/${p1}`, { token: a.token, body: { memberIds: 'x' } })).status).toBe(400);

    const tagged = await call('PUT', `${url}/photos/${p1}`, { token: a.token, body: { memberIds: [host.id, b.id, a.id] } });
    expect(tagged.status).toBe(200);
    expect(tagged.body.myPhotos[0].people).toEqual([
      { memberId: host.id, consent: 'PENDING' }, { memberId: b.id, consent: 'PENDING' }, { memberId: a.id, consent: 'OK' },
    ]);
    await call('PUT', `${url}/photos/${p2}`, { token: a.token, body: { memberIds: [b.id] } });
    // 같은 사람에게서 두 장 — 안 읽은 알림은 하나
    expect(await notificationsOf(b.id, 'PHOTO_TAGGED')).toHaveLength(1);
    expect(await notificationsOf(a.id, 'PHOTO_TAGGED')).toHaveLength(0);

    const mine = (await call('GET', url, { token: b.token })).body;
    expect(mine.aboutMe).toHaveLength(2);
    expect(mine.aboutMe[0].takenBy).toMatchObject({ memberId: a.id, instagramId: 'a.snap' });
    expect((await call('PUT', `${url}/photos/${p1}/consent`, { token: b.token, body: { consent: 'MAYBE' } })).status).toBe(400);
    expect((await call('PUT', `${url}/photos/${p1}/consent`, { token: out.token, body: { consent: 'OK' } })).status).toBe(403);
    expect((await call('PUT', `${url}/photos/${p1}/consent`, { token: b.token, body: { consent: 'OK' } })).status).toBe(200);
    const no = (await call('PUT', `${url}/photos/${p2}/consent`, { token: b.token, body: { consent: 'NO' } })).body;
    expect(no.aboutMe.map((x: any) => x.consent)).toEqual(['OK', 'NO']);

    // 목록에서 빼면 줄이 사라진다
    const less = (await call('PUT', `${url}/photos/${p1}`, { token: a.token, body: { memberIds: [b.id] } })).body;
    expect(less.myPhotos[0].people).toEqual([{ memberId: b.id, consent: 'OK' }]);

    // 게시물을 지우면 표시도 함께
    expect((await call('DELETE', `/api/gatherings/posts/${post.id}`, { token: a.token })).status).toBe(204);
    expect((await call('GET', url, { token: b.token })).body.aboutMe).toEqual([]);
    expect((await call('GET', '/api/gatherings/99999999/photo-credits', { token: a.token })).status).toBe(404);
  });

  it('모집 중엔 표시할 수 없다', async () => {
    const host = await signupAndLogin();
    const g = (await call('POST', '/api/gatherings', { token: host.token, body: {
      title: '모집 중 출사', location: '서울', maxParticipants: 5,
      startDateTime: `${Y}-02-10T18:00:00`, endDateTime: `${Y}-02-10T21:00:00`, recruitmentEndDateTime: `${Y}-02-09T18:00:00`,
    } })).body;
    const r = await call('PUT', `/api/gatherings/${g.id}/photo-credits/photos/1`, { token: host.token, body: { memberIds: [] } });
    expect(r.status).toBe(400);
  });
});
