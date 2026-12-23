import { normalizeReport, scrub } from './scrub';

test('이메일·전화·토큰·주소의 쿼리를 지운다', () => {
  expect(scrub('실패 kim.a@test.com 010-1234-5678 eyJhbGci.eyJzdWIi.sig', 200)).toBe('실패 [이메일] [전화] [토큰]');
  expect(scrub('GET https://x.kr/reset-password?token=abc 실패', 200)).toBe('GET https://x.kr/reset-password 실패');
  expect(scrub('https://x.kr/proof/1234567890abcdef1234567890abcdef', 200)).toBe('https://x.kr/proof/:token');
});

test('스택의 파일 이름과 줄 번호는 남긴다', () => {
  expect(scrub('at f (https://x.kr/_next/static/chunks/a1.js?v=2:10:5)', 200)).toBe('at f (https://x.kr/_next/static/chunks/a1.js:10:5)');
  expect(scrub('at f (https://x.kr/_next/static/chunks/a1.js:10:5)', 200)).toBe('at f (https://x.kr/_next/static/chunks/a1.js:10:5)');
});

test('경로의 비밀 토큰을 가리고, 내용이 없는 신고는 버린다', () => {
  expect(normalizeReport({ message: 'x', path: '/b/secret' })).toEqual({ message: 'x', stack: '', path: '/b/:token' });
  for (const bad of [null, 'x', {}, { message: ' ' }, { message: 3 }]) expect(normalizeReport(bad)).toBeNull();
});
