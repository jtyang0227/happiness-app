import { describe, expect, it } from 'vitest';
import { isSafeInternalPath, safeHref } from './safeUrl';

describe('safeHref', () => {
  it('http(s)만 통과, 스킴 없는 옛 값은 https://를 붙인다', () => {
    expect(safeHref('https://a.com/x')).toBe('https://a.com/x');
    expect(safeHref(' http://a.com ')).toBe('http://a.com');
    expect(safeHref('a.com/p')).toBe('https://a.com/p');
  });
  it('스크립트·데이터 주소와 빈 값은 undefined', () => {
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' javascript:x', 'java\tscript:x', 'data:text/html,x', 'vbscript:x', '', null, undefined]) {
      expect(safeHref(bad as any)).toBeUndefined();
    }
  });
});

describe('isSafeInternalPath', () => {
  it('같은 사이트 경로만', () => {
    expect(isSafeInternalPath('/gatherings/3?tab=info')).toBe(true);
    for (const bad of ['//evil.com', '/\\evil.com', '/\\/evil.com', 'https://evil.com', 'evil', '/a\nb', '', null]) {
      expect(isSafeInternalPath(bad), String(bad)).toBe(false);
    }
  });
});
