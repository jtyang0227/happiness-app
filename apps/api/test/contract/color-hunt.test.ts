import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 색 사냥(시안 H) — 새 API에만 있는 경로.
afterAll(closeDb);

const Y = new Date().getUTCFullYear() + 1;
const palette = [{ hex: '#2b3036', name: '먹색 바다' }, { hex: '#E7B7B0', name: '새벽 분홍' }, { hex: '#B23A30', name: '등대 빨강' }];

describe.skipIf(IS_SPRING)('색 사냥', () => {
  it('만든 사람만 저장 → 공개 조회 → 출사 중엔 사진 목록 → 지우기', async () => {
    const host = await signupAndLogin();
    const a = await signupAndLogin();
    const g = (await call('POST', '/api/gatherings', { token: host.token, body: {
      title: '경포 출사', location: '강릉 경포대', maxParticipants: 5,
      startDateTime: `${Y}-01-10T06:30:00`, endDateTime: `${Y}-01-10T10:00:00`, recruitmentEndDateTime: `${Y}-01-09T18:00:00`,
    } })).body;
    const url = `/api/gatherings/${g.id}/color-hunt`;
    expect((await call('GET', url)).body).toEqual({ colors: [], status: 'RECRUITING', photos: [] });
    await call('POST', `/api/gatherings/${g.id}/participation`, { token: a.token, body: { status: 'PARTICIPATING' } });

    expect((await call('PUT', url, { token: a.token, body: { colors: palette } })).status).toBe(403);
    expect((await call('PUT', url, { body: { colors: palette } })).status).toBe(401);
    const short = await call('PUT', url, { token: host.token, body: { colors: palette.slice(0, 2) } });
    expect(short.status).toBe(400);
    expect(short.body.message).toBe('색은 3~5개를 골라 주세요.');

    const saved = await call('PUT', url, { token: host.token, body: { colors: palette } });
    expect(saved.status).toBe(200);
    expect(saved.body.colors[0]).toEqual({ hex: '#2B3036', name: '먹색 바다' });
    expect((await call('GET', url)).body.photos).toEqual([]);

    await call('POST', `/api/gatherings/${g.id}/start`, { token: host.token });
    await call('POST', `/api/gatherings/${g.id}/posts`, { token: a.token, body: { content: '현장', photos: [{ imageUrl: 'https://example.com/a.jpg', sortOrder: 0 }] } });
    const got = (await call('GET', url)).body;
    expect(got.status).toBe('ONGOING');
    expect(got.photos).toEqual([{ id: expect.any(Number), imageUrl: 'https://example.com/a.jpg', memberId: a.id, memberName: expect.any(String) }]);

    expect((await call('PUT', url, { token: host.token, body: { colors: [] } })).body).toEqual({ colors: [] });
    await call('POST', `/api/gatherings/${g.id}/end`, { token: host.token });
    expect((await call('PUT', url, { token: host.token, body: { colors: palette } })).status).toBe(400);
    expect((await call('GET', '/api/gatherings/99999999/color-hunt')).status).toBe(404);
  });
});
