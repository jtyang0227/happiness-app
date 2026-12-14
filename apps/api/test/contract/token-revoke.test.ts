import { describe, expect, it } from 'vitest';
import { IS_SPRING, PASSWORD, call, signupAndLogin, uniq } from './helpers.js';
import { insertResetToken, makeAdmin } from './db.js';

// 로그인 강화(Rust 전환 R2, 2026-12-13 master와 같은 `pwdcut:{회원}`로) — 비밀번호 변경·모든 기기 로그아웃·정지 이후 남은 토큰을 바로 끊는다.
// Spring에는 없는 동작이라 Spring에선 건너뛴다. Redis가 있어야 한다(없으면 fail-open이라 끊기지 않음).
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loginOn(email: string, password: string, deviceId: string) {
  const r = await call('POST', '/api/auth/login', { body: { email, password, deviceId } });
  expect(r.status).toBe(200);
  return r.body.data as { accessToken: string; refreshToken: string };
}

describe.skipIf(IS_SPRING)('토큰 일괄 무효화', () => {
  it('비밀번호를 바꾸면 다른 기기는 끊기고, 바꾼 기기는 refresh로 이어 쓴다', async () => {
    const u = await signupAndLogin();
    const a = await loginOn(u.email, PASSWORD, 'dev-a');
    const b = await loginOn(u.email, PASSWORD, 'dev-b');
    await sleep(1100); // 발급 시각(초)보다 뒤에 바꿔야 이전 토큰으로 판정된다
    const done = await call('PUT', `/api/auth/member/${u.id}/password`, {
      token: a.accessToken, headers: { 'X-Device-Id': 'dev-a' }, body: { currentPassword: PASSWORD, newPassword: 'Another1!!' },
    });
    expect(done.status).toBe(200);

    // 다른 기기의 access token은 바로 거절, 바꾼 기기(지금 요청의 토큰)는 그대로
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: b.accessToken })).status).toBe(401);
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: a.accessToken })).status).toBe(200);
    // 다른 기기의 refresh token은 지워졌다
    const rb = await call('POST', '/api/auth/refresh', { body: { refreshToken: b.refreshToken, deviceId: 'dev-b' } });
    expect(rb.status).toBe(401);
    expect(rb.body.code).toBe('A004');
    // 바꾼 기기는 refresh로 새 토큰을 받아 계속 쓴다
    const ra = await call('POST', '/api/auth/refresh', { body: { refreshToken: a.refreshToken, deviceId: 'dev-a' } });
    expect(ra.status).toBe(200);
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: ra.body.data.accessToken })).status).toBe(200);
  });

  it('모든 기기 로그아웃은 다른 기기의 access token도 끊는다', async () => {
    const u = await signupAndLogin();
    const a = await loginOn(u.email, PASSWORD, 'dev-a');
    const b = await loginOn(u.email, PASSWORD, 'dev-b');
    await sleep(1100);
    expect((await call('POST', '/api/auth/logout', { token: a.accessToken, body: { allDevices: true } })).status).toBe(200);
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: b.accessToken })).status).toBe(401);
    expect((await call('POST', '/api/auth/refresh', { body: { refreshToken: b.refreshToken, deviceId: 'dev-b' } })).status).toBe(401);
    // 다시 로그인하면 정상
    const again = await loginOn(u.email, PASSWORD, 'dev-b');
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: again.accessToken })).status).toBe(200);
  });

  it('정지하면 남은 토큰으로 쓰지도, 재발급하지도 못하고, 해제 후 다시 로그인된다', async () => {
    const admin = await signupAndLogin();
    await makeAdmin(admin.id);
    const u = await signupAndLogin();
    const s = await call('PUT', `/api/auth/member/${u.id}/status`, { token: admin.token, body: { status: 'SUSPENDED' } });
    expect(s.status).toBe(200);
    expect(s.body.data.status).toBe('SUSPENDED');
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: u.token })).status).toBe(401);
    expect((await call('POST', '/api/auth/refresh', { body: { refreshToken: u.refreshToken } })).status).toBe(401);
    const locked = await call('POST', '/api/auth/login', { body: { email: u.email, password: PASSWORD } });
    expect(locked.status).toBe(423);
    expect(locked.body.code).toBe('A006');
    expect((await call('PUT', `/api/auth/member/${u.id}/status`, { token: admin.token, body: { status: 'active' } })).status).toBe(200);
    expect((await call('POST', '/api/auth/login', { body: { email: u.email, password: PASSWORD } })).status).toBe(200);
  });

  it('비밀번호 재설정 링크로 바꾸면 남은 access token도 바로 끊긴다', async () => {
    const u = await signupAndLogin();
    await sleep(1100);
    const raw = `ct-raw-${uniq()}-${uniq()}`;
    await insertResetToken(u.id, raw);
    expect((await call('POST', '/api/auth/password-reset/confirm', { body: { token: raw, newPassword: 'ResetPw1!!' } })).status).toBe(200);
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: u.token })).status).toBe(401);
    const again = await call('POST', '/api/auth/login', { body: { email: u.email, password: 'ResetPw1!!' } });
    expect((await call('GET', `/api/auth/member/${u.id}`, { token: again.body.data.accessToken })).status).toBe(200);
  });
});
