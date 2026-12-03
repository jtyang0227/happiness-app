import type { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { siteUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const s = db();
  const [archives, collections] = await Promise.all([
    s`select slug, updated_at from archives where status = 'published' and deleted_at is null order by published_at desc limit 5000`,
    s`select slug, updated_at from collections where status = 'published' and deleted_at is null`,
  ]);
  return [
    ...['', '/archive', '/collections', '/discover', '/about'].map((p) => ({ url: base + p })),
    ...archives.map((a) => ({ url: `${base}/archive/${a.slug}`, lastModified: a.updated_at })),
    ...collections.map((c) => ({ url: `${base}/collections/${c.slug}`, lastModified: c.updated_at })),
  ];
}
