import { describe, expect, it } from 'vitest';
import { naverEmail } from '../../src/oauth/oauth.service.js';

describe('네이버 이메일 — 확인 여부를 주지 않으므로 @naver.com만 쓴다', () => {
  it('@naver.com은 소문자·공백 정리 후 그대로', () => {
    expect(naverEmail(' Me@Naver.com ', 'n1')).toBe('me@naver.com');
  });
  it('다른 도메인·없음·이상한 값은 자리표시 주소(기존 이메일 계정에 연결하지 않는다)', () => {
    expect(naverEmail('victim@gmail.com', 'n1')).toBe('n1@naver.user');
    expect(naverEmail('@naver.com', 'n1')).toBe('n1@naver.user');
    expect(naverEmail(undefined, 'n1')).toBe('n1@naver.user');
    expect(naverEmail(123, 'n1')).toBe('n1@naver.user');
  });
});
