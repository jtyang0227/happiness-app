import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, makeAdmin } from './db.js';
import { IS_SPRING, PASSWORD, call, signupAndLogin } from './helpers.js';

afterAll(closeDb);

/** 배포 전 접근 권한 점검(2026-12-10)에서 고친 것 — Spring에는 없는 의도적 차이라 새 API에서만 */
describe.skipIf(IS_SPRING)('접근 권한', () => {
  it('남의 저장함은 403, 본인·관리자는 200', async () => {
    const a = await signupAndLogin(); const b = await signupAndLogin(); const admin = await signupAndLogin();
    await makeAdmin(admin.id);
    expect((await call('GET', `/api/photos/saves/${a.id}`, { token: a.token })).status).toBe(200);
    const other = await call('GET', `/api/photos/saves/${a.id}`, { token: b.token });
    expect(other.status).toBe(403);
    expect(other.body).toMatchObject({ status: 'error', message: '본인 저장함만 볼 수 있습니다.' });
    expect((await call('GET', `/api/photos/saves/${a.id}`, { token: admin.token })).status).toBe(200);
  });

  it('남의 통계에는 받은 문의 수가 null, 본인에게는 숫자', async () => {
    const a = await signupAndLogin(); const b = await signupAndLogin();
    await call('POST', '/api/inquiry', { body: { receiverMemberId: a.id, senderName: '고객', senderEmail: 'c@x.com', message: '문의' } });
    const mine = (await call('GET', `/api/auth/member/${a.id}/stats`, { token: a.token })).body.data;
    expect(mine).toMatchObject({ inquiryCount: 1, unreadInquiryCount: 1 });
    const other = (await call('GET', `/api/auth/member/${a.id}/stats`, { token: b.token })).body.data;
    expect(other).toMatchObject({ photoCount: 0, inquiryCount: null, unreadInquiryCount: null });
  });

  it('정지된 회원은 남은 access token으로도 401, 해제 후엔 다시 로그인하면 동작', async () => {
    const u = await signupAndLogin(); const admin = await signupAndLogin();
    await makeAdmin(admin.id);
    expect((await call('GET', '/api/series/mine', { token: u.token })).status).toBe(200);
    // 토큰 발급 시각(iat)은 초 단위 — 같은 초에 정지하면 정지 전 토큰이 끊기지 않으므로 1초 넘겨서 정지한다
    await new Promise((r) => setTimeout(r, 1100));
    expect((await call('PUT', `/api/auth/member/${u.id}/status`, { token: admin.token, body: { status: 'SUSPENDED' } })).status).toBe(200);
    expect((await call('GET', '/api/series/mine', { token: u.token })).status).toBe(401);
    // 공개 경로는 비로그인처럼 열린다
    expect((await call('GET', '/api/photos', { token: u.token })).status).toBe(200);
    expect((await call('POST', '/api/auth/login', { body: { email: u.email, password: PASSWORD } })).status).toBe(423);
    expect((await call('PUT', `/api/auth/member/${u.id}/status`, { token: admin.token, body: { status: 'ACTIVE' } })).status).toBe(200);
    // 정지 때 끊긴 토큰은 해제해도 그대로 끊겨 있고(토큰 버전), 다시 로그인하면 된다
    expect((await call('GET', '/api/series/mine', { token: u.token })).status).toBe(401);
    const again = await call('POST', '/api/auth/login', { body: { email: u.email, password: PASSWORD } });
    expect(again.status).toBe(200);
    expect((await call('GET', '/api/series/mine', { token: again.body.data.accessToken })).status).toBe(200);
  });

  it('남의 가격표·브랜드 수정은 404(이전엔 500)', async () => {
    const a = await signupAndLogin(); const b = await signupAndLogin();
    const p = (await call('POST', '/api/pricing', { token: a.token, body: { name: '기본' } })).body.id;
    const br = (await call('POST', '/api/brands', { token: a.token, body: { name: '브랜드' } })).body.id;
    expect((await call('PUT', `/api/pricing/${p}`, { token: b.token, body: { name: 'x' } })).status).toBe(404);
    expect((await call('PUT', `/api/brands/${br}`, { token: b.token, body: { name: 'x' } })).status).toBe(404);
    expect((await call('PUT', `/api/pricing/${p}`, { token: a.token, body: { name: '수정' } })).status).toBe(200);
  });
});
