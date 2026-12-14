import { describe, expect, it } from 'vitest';
import { BASE, call, signupAndLogin, uniq } from './helpers.js';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
/** 서명 없는 가짜 id_token — 2026-12-11부터 거절돼야 한다(예전엔 페이로드만 읽어 통과했다) */
const fakeIdToken = (payload: object) => `${b64({ alg: 'none' })}.${b64(payload)}.sig`;

async function appleCallback(form: Record<string, string>) {
  const r = await fetch(`${BASE}/api/auth/oauth/apple/callback`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': `10.9.${Math.floor(Math.random() * 250)}.1` },
    body: new URLSearchParams(form).toString(),
  });
  return { status: r.status, location: r.headers.get('location') ?? '' };
}

describe('OAuth — Apple form_post 콜백', () => {
  it('카카오·네이버: code 없음 400, 키 미설정 503 또는 공급자 거절 401 (2026-12-13부터 500이 아니다)', async () => {
    for (const p of ['kakao', 'naver']) {
      const none = await call('POST', `/api/auth/oauth/${p}`, { body: {} });
      expect(none.status, p).toBe(400);
      expect(none.body).toMatchObject({ success: false, code: 'C002' });
      const bad = await call('POST', `/api/auth/oauth/${p}`, { body: { code: 'not-a-real-code', state: 's' } });
      expect([401, 503], p).toContain(bad.status);
      expect(bad.body.success).toBe(false);
    }
  }, 30000);

  it('소셜 로그인은 주소당 10분 30번', async () => {
    const ip = { 'X-Forwarded-For': `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) codes.push((await call('POST', '/api/auth/oauth/kakao', { body: {}, headers: ip })).status);
    expect(codes.slice(0, 30).every((c) => c === 400)).toBe(true);
    expect(codes[30]).toBe(429);
  }, 30000);

  it('Google: code 없음 400, 키 미설정 503 또는 공급자 거절 401 (2026-12-11부터 500이 아니다)', async () => {
    const none = await call('POST', '/api/auth/oauth/google', { body: {} });
    expect(none.status).toBe(400);
    expect(none.body).toMatchObject({ success: false });
    const bad = await call('POST', '/api/auth/oauth/google', { body: { code: 'not-a-real-code' } });
    expect([401, 503]).toContain(bad.status);
    expect(bad.body.success).toBe(false);
  }, 30000);

  it('서명 없는 가짜 id_token은 거절 — 남의 이메일을 넣어도 토큰이 나오지 않는다 (2026-12-11 보안 수정)', async () => {
    const { email } = await signupAndLogin();
    const r = await appleCallback({ id_token: fakeIdToken({ sub: `apple-${uniq()}`, email, email_verified: true }) });
    expect(r.status).toBe(302);
    expect(r.location).toMatch(/\/oauth\/apple\/result\?error=apple_login_failed$/);
    expect(r.location).not.toContain('accessToken');
  });

  it('id_token 없음·깨짐 → 302 ?error=apple_login_failed', async () => {
    for (const form of [{}, { id_token: 'not-a-jwt' }] as Record<string, string>[]) {
      const r = await appleCallback(form);
      expect(r.status).toBe(302);
      expect(r.location).toMatch(/\/oauth\/apple\/result\?error=apple_login_failed$/);
    }
  });
});
