import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthService } from '../../src/oauth/oauth.service.js';

/** 구글 응답을 흉내 낸 fetch + 회원 표 흉내 — 서버·DB 없이 연결 규칙만 본다 */
function setup(userinfo: Record<string, unknown>, existing: { email?: string; provider?: string; provider_id?: string } | null) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = String(url).includes('/token') ? { access_token: 'at' } : userinfo;
    return new Response(JSON.stringify(body), { status: 200 });
  }));
  const created: any[] = [];
  const row = (d: any) => ({ id: 7n, status: 'ACTIVE', authority: 'US', ...d });
  const prisma: any = {
    members: {
      findFirst: async ({ where }: any) => (existing && existing.provider === where.provider && existing.provider_id === where.provider_id ? row(existing) : null),
      findUnique: async ({ where }: any) => (existing && existing.email === where.email ? row(existing) : null),
      create: async ({ data }: any) => { created.push(data); return row({ ...data, id: 9n }); },
    },
  };
  return { svc: new OAuthService(prisma), created };
}

describe('Google 로그인 — 계정 연결 규칙', () => {
  beforeEach(() => { process.env.GOOGLE_CLIENT_ID = 'id'; process.env.GOOGLE_CLIENT_SECRET = 'secret'; });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_SECRET; });

  it('확인된 이메일은 대소문자 무관하게 기존 이메일 계정으로 들어간다', async () => {
    const { svc, created } = setup({ id: 'g1', email: 'User@Test.com', verified_email: true, name: '홍길동' }, { email: 'user@test.com', provider: 'local' });
    const m = await svc.google('code');
    expect(m.email).toBe('user@test.com');
    expect(created).toHaveLength(0);
  });

  it('확인 안 된 이메일은 기존 계정에 연결하지 않고 새 계정(자리 이메일)', async () => {
    const { svc, created } = setup({ id: 'g2', email: 'user@test.com', verified_email: false }, { email: 'user@test.com', provider: 'local' });
    await svc.google('code');
    expect(created[0]).toMatchObject({ email: 'g2@google.user', provider: 'google', provider_id: 'g2', name: 'Google 사용자' });
  });

  it('code 없음 400, 키 없음 503, 공급자 거절 401', async () => {
    const { svc } = setup({}, null);
    await expect(svc.google('')).rejects.toMatchObject({ status: 400 });
    delete process.env.GOOGLE_CLIENT_SECRET;
    await expect(svc.google('c')).rejects.toMatchObject({ status: 503 });
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 400 })));
    await expect(svc.google('c')).rejects.toMatchObject({ status: 401 });
  });
});
