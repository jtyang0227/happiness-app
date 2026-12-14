import { beforeEach, describe, expect, it } from 'vitest';
import { consumeOAuthState, newOAuthState, readAppleResult } from './oauthState';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as any).sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe('카카오·네이버 로그인 state', () => {
  it('같은 탭에서 만든 state만 한 번 통과', () => {
    const s = newOAuthState('naver');
    expect(s).toMatch(/^[0-9a-f]{32}$/);
    expect(consumeOAuthState('naver', s)).toBe(true);
    expect(consumeOAuthState('naver', s)).toBe(false); // 다시 쓰면 안 됨
  });
  it('없거나 다르거나 다른 공급자 것이면 거절', () => {
    expect(consumeOAuthState('kakao', null)).toBe(false);
    const s = newOAuthState('kakao');
    expect(consumeOAuthState('naver', s)).toBe(false);
    expect(consumeOAuthState('kakao', 'other')).toBe(false);
  });
});

describe('Apple 로그인 결과 읽기', () => {
  it('새 서버는 # 뒤에서 읽는다', () => {
    const r = readAppleResult('#accessToken=a.b.c&refreshToken=r.s.t&memberId=7', '');
    expect(r).toEqual({ accessToken: 'a.b.c', refreshToken: 'r.s.t', memberId: '7', error: null });
  });
  it('예전 서버의 ? 쿼리도 읽고, 실패는 ?error=', () => {
    expect(readAppleResult('', '?accessToken=a&refreshToken=r&memberId=3')).toMatchObject({ accessToken: 'a', memberId: '3' });
    expect(readAppleResult('', '?error=apple_login_failed')).toMatchObject({ accessToken: null, error: 'apple_login_failed' });
  });
});
