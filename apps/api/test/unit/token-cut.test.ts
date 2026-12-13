import { describe, expect, it } from 'vitest';
import { isBeforeCut } from '../../src/auth/token-store.js';

describe('isBeforeCut — 비밀번호 변경 전에 발급된 access token 거절', () => {
  it('기록이 없으면 통과', () => {
    expect(isBeforeCut(null, { iat: 100, jti: 'a' })).toBe(false);
    expect(isBeforeCut(undefined, { iat: 100, jti: 'a' })).toBe(false);
  });

  it('하한보다 먼저 발급된 토큰은 거절, 같은 초·이후는 통과', () => {
    expect(isBeforeCut('200:', { iat: 199, jti: 'a' })).toBe(true);
    expect(isBeforeCut('200:', { iat: 200, jti: 'a' })).toBe(false);
    expect(isBeforeCut('200:', { iat: 201, jti: 'a' })).toBe(false);
  });

  it('남길 jti(지금 기기)는 하한 전이어도 통과', () => {
    expect(isBeforeCut('200:keep', { iat: 150, jti: 'keep' })).toBe(false);
    expect(isBeforeCut('200:keep', { iat: 150, jti: 'other' })).toBe(true);
  });

  it('깨진 값·iat 없는 토큰은 통과(fail-open)', () => {
    expect(isBeforeCut('abc:', { iat: 1, jti: 'a' })).toBe(false);
    expect(isBeforeCut('200:', { jti: 'a' })).toBe(false);
    expect(isBeforeCut('200', { iat: 199 })).toBe(true);
  });
});
