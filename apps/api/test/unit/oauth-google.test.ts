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

  it('틀린 비밀값·주소는 503(설정 문제), 쓰인·만료된 코드는 401로 구분한다', async () => {
    const { svc } = setup({}, null);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_client', error_description: 'Unauthorized' }), { status: 401 })));
    await expect(svc.google('c')).rejects.toMatchObject({ status: 503 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'redirect_uri_mismatch' }), { status: 400 })));
    await expect(svc.google('c')).rejects.toMatchObject({ status: 503 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Bad Request' }), { status: 400 })));
    await expect(svc.google('c')).rejects.toMatchObject({ status: 401, message: expect.stringContaining('이미 사용') });
  });

  it('환경 변수 앞뒤 공백·줄바꿈은 지우고 구글에 보낸다', async () => {
    process.env.GOOGLE_CLIENT_ID = ' id \n';
    process.env.GOOGLE_CLIENT_SECRET = 'secret\n';
    process.env.GOOGLE_REDIRECT_URI = ' https://happiness.io.kr/oauth/google/callback ';
    const { svc } = setup({ id: 'g3', email: 'a@b.com', verified_email: true }, null);
    await svc.google('code');
    const body = new URLSearchParams(String((fetch as any).mock.calls[0][1].body));
    expect(body.get('client_id')).toBe('id');
    expect(body.get('client_secret')).toBe('secret');
    expect(body.get('redirect_uri')).toBe('https://happiness.io.kr/oauth/google/callback');
    delete process.env.GOOGLE_REDIRECT_URI;
  });
});

describe('Google 설정 오류 로그', () => {
  it('비밀값은 길이·형식만, ID·주소는 그대로 남긴다', async () => {
    const { configShape } = await import('../../src/oauth/oauth.service.js');
    // 실제 키처럼 보이지 않게 실행 중에 만든 가짜 값
    const fakeSecret = ['GOCSPX', 'x'.repeat(28)].join('-');
    const line = configShape({ id: 'test-client-id', secret: fakeSecret, redirect: 'https://happiness.io.kr/oauth/google/callback' });
    expect(line).toBe('id=test-client-id redirect=https://happiness.io.kr/oauth/google/callback secret=GOCSPX/35자');
    expect(line).not.toContain('xxxx');
    expect(configShape({ id: 'x', secret: '****wxyz', redirect: 'r' })).toContain('secret=other/8자');
  });
});
