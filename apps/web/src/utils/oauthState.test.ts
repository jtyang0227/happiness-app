import { beforeEach, describe, expect, it } from 'vitest';
import { consumeOAuthState, newOAuthState } from './oauthState';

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
