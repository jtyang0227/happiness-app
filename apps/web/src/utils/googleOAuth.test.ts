import { describe, expect, it } from 'vitest';
import { apiHealthUrl, buildGoogleAuthUrl } from './googleOAuth';

describe('googleOAuth', () => {
  it('API 주소에서 health 주소를 만든다(끝 /api·슬래시 무관, 없으면 빈 값)', () => {
    expect(apiHealthUrl('https://happiness-api-ts.onrender.com/api')).toBe('https://happiness-api-ts.onrender.com/actuator/health');
    expect(apiHealthUrl('https://x.example.com/api/')).toBe('https://x.example.com/actuator/health');
    expect(apiHealthUrl('')).toBe('');
  });

  it('구글 주소에 state·redirect_uri·기본 범위가 들어간다', () => {
    const u = new URL(buildGoogleAuthUrl('st', 'cid', 'https://happiness.io.kr/oauth/google/callback'));
    expect(u.searchParams.get('state')).toBe('st');
    expect(u.searchParams.get('redirect_uri')).toBe('https://happiness.io.kr/oauth/google/callback');
    expect(u.searchParams.get('scope')).toBe('openid email profile');
  });
});
