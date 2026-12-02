import Link from 'next/link';
import type { CollectionCard as C } from '@/lib/types';
import { ArchiveImage } from '@/components/archive/ArchiveImage';
import { formatDate } from '@/lib/utils';

/** 커버 3장 분할(큰 1 + 작은 2). 커버가 없으면 회색 면. */
export function CollectionCard({ c, priority = false }: { c: C; priority?: boolean }) {
  const [a, b, d] = c.covers;
  return (
    <Link href={`/collections/${c.slug}`} className="group flex flex-col gap-4">
      <div className="grid aspect-[4/3] grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 bg-ivory">
        <div className="row-span-2 overflow-hidden">{a ? <ArchiveImage media={a} fill className="h-full" sizes="(min-width: 768px) 25vw, 66vw" priority={priority} /> : <div className="h-full bg-[#E8E4DC]" />}</div>
        <div className="overflow-hidden">{b ? <ArchiveImage media={b} fill className="h-full" sizes="15vw" /> : <div className="h-full bg-[#D9D4CA]" />}</div>
        <div className="overflow-hidden">{d ? <ArchiveImage media={d} fill className="h-full" sizes="15vw" /> : <div className="h-full bg-[#C9C2B6]" />}</div>
      </div>
      <p className="meta">{c.count} ITEMS{c.publishedAt ? ` · ${formatDate(c.publishedAt)}` : ''}{c.curator ? ` · ${c.curator.toUpperCase()}` : ''}</p>
      <h2 className="text-2xl font-semibold tracking-[-0.02em] group-hover:underline">{c.title}</h2>
      {c.description ? <p className="prose-kr text-[15px]">{c.description}</p> : null}
    </Link>
  );
}
