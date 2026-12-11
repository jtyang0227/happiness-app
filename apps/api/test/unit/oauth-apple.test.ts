import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPLE_ISSUER, appleJwksResolver, verifyAppleIdToken } from '../../src/oauth/apple-id-token.js';
import { OAuthService } from '../../src/oauth/oauth.service.js';

/** Apple 대신 이 테스트가 만든 RSA 키로 서명 — 서버·네트워크 없이 검증 규칙만 본다 */
const apple = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KID = 'test-kid';
const AUD = 'com.happiness.gallery.web';
const resolver = async (kid: string) => (kid === KID ? apple.publicKey : null);

function sign(payload: object, opts: { key?: typeof apple.privateKey; kid?: string; aud?: string; iss?: string; expiresIn?: number } = {}) {
  return jwt.sign(payload, opts.key ?? apple.privateKey, {
    algorithm: 'RS256', keyid: opts.kid ?? KID, audience: opts.aud ?? AUD, issuer: opts.iss ?? APPLE_ISSUER, expiresIn: opts.expiresIn ?? 600,
  });
}

describe('Apple id_token 검증', () => {
  it('Apple 키로 서명되고 iss·aud·exp가 맞으면 통과', async () => {
    const c = await verifyAppleIdToken(sign({ sub: 'a1', email: 'x@test.com', email_verified: 'true' }), AUD, resolver);
    expect(c.sub).toBe('a1');
  });

  it('서명 없는 가짜 토큰(예전에 통과하던 것)은 거절', async () => {
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const fake = `${b64({ alg: 'none' })}.${b64({ sub: 'a1', email: 'victim@test.com' })}.sig`;
    await expect(verifyAppleIdToken(fake, AUD, resolver)).rejects.toThrow();
  });

  it('다른 키로 서명·다른 대상·다른 발급자·만료·모르는 kid는 거절', async () => {
    await expect(verifyAppleIdToken(sign({ sub: 'a1' }, { key: other.privateKey }), AUD, resolver)).rejects.toThrow();
    await expect(verifyAppleIdToken(sign({ sub: 'a1' }, { aud: 'someone.else' }), AUD, resolver)).rejects.toThrow();
    await expect(verifyAppleIdToken(sign({ sub: 'a1' }, { iss: 'https://evil.example' }), AUD, resolver)).rejects.toThrow();
    await expect(verifyAppleIdToken(sign({ sub: 'a1' }, { expiresIn: -10 }), AUD, resolver)).rejects.toThrow();
    await expect(verifyAppleIdToken(sign({ sub: 'a1' }, { kid: 'nope' }), AUD, resolver)).rejects.toThrow();
  });

  it('HS256으로 바꿔 공개키를 비밀키처럼 쓰는 토큰(알고리즘 바꿔치기)은 거절', async () => {
    const pem = apple.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const forged = jwt.sign({ sub: 'a1' }, pem, { algorithm: 'HS256', keyid: KID, audience: AUD, issuer: APPLE_ISSUER });
    await expect(verifyAppleIdToken(forged, AUD, resolver)).rejects.toThrow();
  });

  it('JWKS는 캐시하고, 모르는 kid가 연달아 와도 다시 받지 않는다', async () => {
    const jwk = apple.publicKey.export({ format: 'jwk' });
    const fetchJwks = vi.fn(async () => ({ keys: [{ ...jwk, kid: KID, alg: 'RS256', use: 'sig' }] }));
    const r = appleJwksResolver(fetchJwks);
    expect(await r(KID)).not.toBeNull();
    expect(await r(KID)).not.toBeNull();
    expect(await r('random-1')).toBeNull();
    expect(await r('random-2')).toBeNull();
    expect(fetchJwks).toHaveBeenCalledTimes(1);
  });
});

/** 회원 표 흉내 — 이메일 연결 규칙만 본다 */
function service(existing: { email: string; provider: string } | null) {
  const created: any[] = [];
  const row = (d: any) => ({ id: 7n, status: 'ACTIVE', authority: 'US', ...d });
  const prisma: any = {
    members: {
      findFirst: async () => null,
      findUnique: async ({ where }: any) => (existing && existing.email === where.email ? row(existing) : null),
      create: async ({ data }: any) => { created.push(data); return row({ ...data, id: 9n }); },
    },
  };
  const svc = new OAuthService(prisma);
  (svc as any).appleKeys = resolver;
  return { svc, created };
}

describe('Apple 로그인 — 계정 연결 규칙', () => {
  beforeEach(() => { process.env.APPLE_CLIENT_ID = AUD; });
  afterEach(() => { delete process.env.APPLE_CLIENT_ID; });

  it('APPLE_CLIENT_ID가 없으면 진짜 토큰이어도 거절', async () => {
    delete process.env.APPLE_CLIENT_ID;
    const { svc, created } = service({ email: 'victim@test.com', provider: 'local' });
    await expect(svc.apple(sign({ sub: 'a1', email: 'victim@test.com', email_verified: true }))).rejects.toThrow();
    expect(created).toHaveLength(0);
  });

  it('가짜 토큰에 남의 이메일을 넣어도 그 계정으로 들어가지 못한다', async () => {
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const { svc } = service({ email: 'victim@test.com', provider: 'local' });
    await expect(svc.apple(`${b64({ alg: 'none' })}.${b64({ sub: 'x', email: 'victim@test.com' })}.sig`)).rejects.toThrow();
  });

  it('Apple이 확인한 이메일만 기존 계정에 연결한다', async () => {
    const yes = service({ email: 'user@test.com', provider: 'local' });
    expect((await yes.svc.apple(sign({ sub: 'a1', email: 'User@Test.com', email_verified: 'true' }))).email).toBe('user@test.com');

    const no = service({ email: 'user@test.com', provider: 'local' });
    const m = await no.svc.apple(sign({ sub: 'a2', email: 'user@test.com', email_verified: false }));
    expect(m.email).toBe('a2@privaterelay.appleid.com');
    expect(no.created).toHaveLength(1);
  });
});
