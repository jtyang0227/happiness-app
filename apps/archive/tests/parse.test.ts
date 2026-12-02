import { describe, expect, it } from 'vitest';
import { parseMetadata } from '@/lib/import/parse';

describe('parseMetadata', () => {
  it('reads og, canonical, favicon and json-ld author', () => {
    const html = `<html><head><title>Fallback</title>
      <meta property="og:title" content="  Quiet   Concrete ">
      <meta name="description" content="desc">
      <meta property="og:image" content="/img/cover.jpg">
      <meta property="og:site_name" content="Studio">
      <link rel="canonical" href="https://example.com/a">
      <link rel="icon" href="/fav.png">
      <script type="application/ld+json">{"@type":"Article","author":{"name":"Mina"},"datePublished":"2024-01-02"}</script>
    </head></html>`;
    const m = parseMetadata(html, 'https://example.com/a?x=1');
    expect(m.title).toBe('Quiet Concrete');
    expect(m.description).toBe('desc');
    expect(m.image).toBe('https://example.com/img/cover.jpg');
    expect(m.favicon).toBe('https://example.com/fav.png');
    expect(m.author).toBe('Mina');
    expect(m.publishedTime).toBe('2024-01-02');
    expect(m.siteName).toBe('Studio');
  });
  it('ignores javascript: image urls', () => {
    const m = parseMetadata('<meta property="og:image" content="javascript:alert(1)">', 'https://example.com');
    expect(m.image).toBeNull();
  });
});
