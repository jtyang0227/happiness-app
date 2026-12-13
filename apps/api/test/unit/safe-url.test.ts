import { describe, expect, it } from 'vitest';
import { hasNonHttpScheme, normalizeHttpUrl } from '../../src/common/safe-url.js';

const n = (v: unknown, max?: number) => normalizeHttpUrl(v, '웹사이트 주소', max);

describe('회원 링크 정리(normalizeHttpUrl)', () => {
  it('http(s)는 그대로, 스킴이 없으면 https://를 붙인다', () => {
    expect(n('https://mysite.com/a?b=1')).toBe('https://mysite.com/a?b=1');
    expect(n('  http://mysite.com ')).toBe('http://mysite.com');
    expect(n('mysite.com')).toBe('https://mysite.com');
    expect(n('mysite.com:8080/p')).toBe('https://mysite.com:8080/p');
    expect(n('//mysite.com')).toBe('https://mysite.com');
  });

  it('비우기와 값 없음', () => {
    expect(n(null)).toBeNull();
    expect(n(undefined)).toBeNull();
    expect(n('   ')).toBeNull();
  });

  it('스크립트·데이터 주소는 거절한다(대소문자·앞 공백·중간 탭 포함)', () => {
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', '  javascript:alert(1)', 'data:text/html,<b>x</b>',
      'vbscript:x', 'java\tscript:alert(1)', 'https://a.com/\njavascript:x', 'ftp://a.com/f']) {
      expect(() => n(bad), bad).toThrow();
    }
  });

  it('문자열이 아니거나 너무 길면 거절', () => {
    expect(() => n(123)).toThrow();
    expect(() => n({ a: 1 })).toThrow();
    expect(() => n(`https://a.com/${'x'.repeat(300)}`, 300)).toThrow(/300자/);
  });
});

describe('사진 주소 스킴 검사(hasNonHttpScheme) — 값은 그대로 두고 위험한 스킴만', () => {
  it('http(s)·상대 경로·스킴 없는 값은 통과', () => {
    for (const ok of ['https://x/1.jpg', 'http://a.com/b.png', 'u', 'photos/a.jpg', '//cdn.example.com/a.jpg', 'HTTPS://A.COM/x']) {
      expect(hasNonHttpScheme(ok), ok).toBe(false);
    }
  });
  it('스크립트·데이터 등 다른 스킴은 막는다(브라우저가 지우는 공백·탭 포함)', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:x', 'data:image/png;base64,AA', 'vbscript:x', 'blob:https://a/b', 'file:///etc/passwd']) {
      expect(hasNonHttpScheme(bad), bad).toBe(true);
    }
  });
});
