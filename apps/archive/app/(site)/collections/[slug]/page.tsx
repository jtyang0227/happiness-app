import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getCollectionBySlug } from '@/lib/queries/collections';
import { MasonryGrid } from '@/components/archive/Grids';
import { CollectionCard } from '@/components/collection/CollectionCard';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';
const load = cache(getCollectionBySlug);
type P = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
  const c = await load((await params).slug);
  return c ? { title: c.title, description: c.description ?? undefined, alternates: { canonical: `/collections/${c.slug}` } } : { title: 'Not found' };
}

export default async function CollectionDetailPage({ params }: { params: P }) {
  const c = await load((await params).slug);
  if (!c) notFound();
  return (
    <>
      <section className="grid grid-cols-1 gap-8 border-b border-line px-4 pt-8 pb-10 md:grid-cols-12 md:px-10 md:pt-14 md:pb-14">
        <div className="md:col-span-8">
          <p className="eyebrow mb-5"><Link href="/collections" className="hover:underline">Collections</Link> / {c.items.length} items</p>
          <h1 className="text-[44px] leading-[0.95] font-extrabold tracking-[-0.045em] md:text-[88px]">{c.title}</h1>
        </div>
        <div className="flex flex-col gap-4 md:col-span-4 md:self-end">
          {c.description ? <p className="prose-kr text-base">{c.description}</p> : null}
          <p className="meta">CURATED BY {(c.curator ?? 'HAPPINESS').toUpperCase()}{c.publishedAt ? ` · ${formatDate(c.publishedAt)}` : ''}</p>
        </div>
      </section>
      <div className="px-4 pt-8 pb-16 md:px-10">
        {c.items.length ? <MasonryGrid items={c.items} /> : <p className="prose-kr py-16">이 컬렉션에는 아직 자료가 없습니다.</p>}
      </div>
      {c.others.length ? (
        <section className="border-t border-line px-4 py-14 md:px-10">
          <h2 className="mb-8 text-[28px] font-extrabold tracking-[-0.03em] md:text-[40px]">More Collections</h2>
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 md:grid-cols-3">
            {c.others.map((o) => <CollectionCard key={o.id} c={o} />)}
          </div>
        </section>
      ) : null}
    </>
  );
}
