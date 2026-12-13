import { describe, expect, it } from 'vitest';
import { appleResultUrl, naverEmail } from '../../src/oauth/oauth.service.js';

describe('네이버 이메일 — 기존 계정 연결 조건 (2026-12-13)', () => {
  it('네이버 자기 메일만 실제 주소(소문자·공백 제거)', () => {
    expect(naverEmail(' User@Naver.com ', 'n1')).toBe('user@naver.com');
  });
  it('다른 도메인 연락처 이메일·없음·이상한 값은 자리 이메일', () => {
    expect(naverEmail('victim@gmail.com', 'n2')).toBe('n2@naver.user');
    expect(naverEmail(undefined, 'n3')).toBe('n3@naver.user');
    expect(naverEmail('a@naver.com.evil.io', 'n4')).toBe('n4@naver.user');
    expect(naverEmail('a b@naver.com', 'n5')).toBe('n5@naver.user');
  });
});

describe('Apple 결과 주소 — 토큰은 # 뒤', () => {
  it('쿼리가 아니라 # 뒤에, 값은 인코딩', () => {
    const url = appleResultUrl('https://happiness.io.kr/oauth/apple/result', 'a.b+c', 'r/s', 7);
    expect(url).toBe('https://happiness.io.kr/oauth/apple/result#accessToken=a.b%2Bc&refreshToken=r%2Fs&memberId=7');
    expect(url.split('#')[0]).not.toContain('accessToken');
  });
});
