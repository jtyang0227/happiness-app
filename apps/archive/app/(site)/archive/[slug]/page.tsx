import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getArchiveBySlug, relatedArchives } from '@/lib/queries/archives';
import { FormatDetail } from '@/components/archive/detail/FormatDetail';
import { RelatedArchives } from '@/components/archive/RelatedArchives';
import { archiveNo, siteUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const load = cache(getArchiveBySlug);
type P = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
  const a = await load((await params).slug);
  if (!a) return { title: 'Not found' };
  const img = a.gallery[0] ?? a.media;
  return {
    title: a.title,
    description: a.description ?? `${archiveNo(a.no)} · ${a.format.name}`,
    alternates: { canonical: `/archive/${a.slug}` },
    openGraph: { title: a.title, description: a.description ?? undefined, images: img ? [{ url: img.url.startsWith('/') ? siteUrl() + img.url : img.url, alt: img.alt }] : [] },
  };
}

export default async function ArchiveDetailPage({ params }: { params: P }) {
  const a = await load((await params).slug);
  if (!a) notFound();
  const related = await relatedArchives(a.id, 6);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: a.title,
    description: a.description ?? undefined,
    creator: a.creators.map((c) => ({ '@type': 'Organization', name: c.name })),
    keywords: a.tags.map((t) => t.name).join(', '),
    url: `${siteUrl()}/archive/${a.slug}`,
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <FormatDetail a={a} />
      <RelatedArchives items={related} />
    </>
  );
}
