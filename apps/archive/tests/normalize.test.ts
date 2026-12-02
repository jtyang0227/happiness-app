import { describe, expect, it } from 'vitest';
import { normalizeUrl } from '@/lib/import/normalize';

describe('normalizeUrl', () => {
  it('treats common variants as the same', () => {
    const a = normalizeUrl('https://www.Example.com/path/?utm_source=x&b=2&a=1#top');
    const b = normalizeUrl('http://example.com:80/path?a=1&b=2&fbclid=zz');
    expect(a).toBe('https://example.com/path?a=1&b=2');
    expect(b).toBe(a);
  });
  it('drops the root slash', () => expect(normalizeUrl('https://example.com/')).toBe('https://example.com'));
  it('rejects non-http', () => expect(normalizeUrl('javascript:alert(1)')).toBeNull());
});
