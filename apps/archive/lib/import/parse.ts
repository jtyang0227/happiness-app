import * as cheerio from 'cheerio';

export interface ExtractedMetadata {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
  author: string | null;
  publishedTime: string | null;
  canonical: string | null;
  type: string | null;
}

const clean = (s: string | undefined | null, max = 500) => {
  const v = (s ?? '').replace(/\s+/g, ' ').trim();
  return v ? v.slice(0, max) : null;
};

function absolute(u: string | null, base: string) {
  if (!u) return null;
  try {
    const x = new URL(u, base);
    return x.protocol === 'http:' || x.protocol === 'https:' ? x.toString() : null;
  } catch {
    return null;
  }
}

/** OG·Twitter·meta·JSON-LD에서 미리보기 정보를 뽑는다. 결과는 사람이 확인·수정한 뒤에만 저장한다. */
export function parseMetadata(html: string, pageUrl: string): ExtractedMetadata {
  const $ = cheerio.load(html.slice(0, 2_000_000));
  const meta = (...keys: string[]) => {
    for (const k of keys) {
      const v = $(`meta[property="${k}"]`).attr('content') ?? $(`meta[name="${k}"]`).attr('content');
      if (v && v.trim()) return v;
    }
    return null;
  };
  let ld: Record<string, unknown> = {};
  $('script[type="application/ld+json"]').each((_, el) => {
    if (Object.keys(ld).length) return;
    try {
      const j = JSON.parse($(el).text());
      const node = Array.isArray(j) ? j[0] : j?.['@graph']?.[0] ?? j;
      if (node && typeof node === 'object') ld = node;
    } catch {
      /* 잘못된 JSON-LD는 무시 */
    }
  });
  const ldAuthor = (() => {
    const a = ld.author as unknown;
    if (typeof a === 'string') return a;
    if (Array.isArray(a)) return (a[0] as { name?: string })?.name ?? null;
    return (a as { name?: string } | undefined)?.name ?? null;
  })();
  const icon = $('link[rel="icon"]').attr('href') ?? $('link[rel="shortcut icon"]').attr('href') ?? $('link[rel="apple-touch-icon"]').attr('href') ?? '/favicon.ico';
  return {
    title: clean(meta('og:title', 'twitter:title') ?? $('title').first().text() ?? (ld.headline as string), 200),
    description: clean(meta('og:description', 'twitter:description', 'description') ?? (ld.description as string), 1000),
    image: absolute(meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src') ?? (typeof ld.image === 'string' ? ld.image : null), pageUrl),
    siteName: clean(meta('og:site_name', 'application-name'), 120),
    favicon: absolute(icon, pageUrl),
    author: clean(meta('author', 'article:author') ?? ldAuthor, 120),
    publishedTime: clean(meta('article:published_time', 'og:published_time', 'date') ?? (ld.datePublished as string), 40),
    canonical: absolute($('link[rel="canonical"]').attr('href') ?? meta('og:url'), pageUrl),
    type: clean(meta('og:type'), 40),
  };
}
