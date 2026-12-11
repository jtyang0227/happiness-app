import { createPublicKey, type KeyObject } from 'node:crypto';
import jwt from 'jsonwebtoken';

/**
 * Apple id_token 검증 (2026-12-11 보안 수정).
 * 예전엔 서명을 보지 않고 가운데 부분만 읽어서, 아무나 만든 가짜 토큰에 남의 이메일을 넣으면 그 계정으로 로그인됐다.
 * 이제 Apple 공개키(JWKS)로 RS256 서명·발급자·대상(APPLE_CLIENT_ID)·만료를 모두 확인한다.
 */
export const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';

export interface AppleClaims {
  sub: string;
  email?: string;
  /** Apple은 true 또는 "true"로 보낸다 */
  email_verified?: boolean | string;
}

export type AppleKeyResolver = (kid: string) => Promise<KeyObject | null>;

/** 서명·iss·aud·exp가 맞으면 클레임, 아니면 예외 */
export async function verifyAppleIdToken(idToken: string, audience: string, resolveKey: AppleKeyResolver): Promise<AppleClaims> {
  const decoded = jwt.decode(idToken, { complete: true });
  const kid = decoded && typeof decoded === 'object' ? decoded.header?.kid : undefined;
  if (!kid || decoded?.header?.alg !== 'RS256') throw new Error('Apple id_token 형식 오류');
  const key = await resolveKey(kid);
  if (!key) throw new Error('Apple 공개키를 찾지 못함');
  const claims = jwt.verify(idToken, key, { algorithms: ['RS256'], issuer: APPLE_ISSUER, audience }) as AppleClaims;
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Apple id_token에 sub가 없음');
  return claims;
}

/** Apple이 확인한 이메일만 true — 이 값이 있을 때만 기존 이메일 계정에 연결한다 */
export function isAppleEmailVerified(c: AppleClaims): boolean {
  return (c.email_verified === true || c.email_verified === 'true') && typeof c.email === 'string' && c.email.includes('@');
}

/**
 * Apple JWKS를 받아 kid별 공개키로 둔다. 1시간 캐시, 모르는 kid가 와도 5분에 한 번만 다시 받는다
 * (가짜 kid로 매 요청마다 Apple을 부르게 만들지 못하게).
 */
export function appleJwksResolver(fetchJwks: () => Promise<{ keys?: unknown[] }> = defaultFetch): AppleKeyResolver {
  let keys = new Map<string, KeyObject>();
  let fetchedAt = 0;
  return async (kid: string) => {
    const age = Date.now() - fetchedAt;
    if (age > 3_600_000 || (!keys.has(kid) && age > 300_000)) {
      const body = await fetchJwks();
      const next = new Map<string, KeyObject>();
      for (const k of body.keys ?? []) {
        const jwk = k as { kid?: string; kty?: string };
        if (typeof jwk.kid !== 'string' || jwk.kty !== 'RSA') continue;
        try { next.set(jwk.kid, createPublicKey({ key: jwk as never, format: 'jwk' })); } catch { /* 잘못된 키는 건너뜀 */ }
      }
      keys = next;
      fetchedAt = Date.now();
    }
    return keys.get(kid) ?? null;
  };
}

async function defaultFetch(): Promise<{ keys?: unknown[] }> {
  const r = await fetch(APPLE_JWKS_URL, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Apple JWKS ${r.status}`);
  return (await r.json()) as { keys?: unknown[] };
}
