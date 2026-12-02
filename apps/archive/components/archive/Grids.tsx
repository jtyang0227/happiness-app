import type { ArchiveCard as Card } from '@/lib/types';
import { archiveNo, formatDate } from '@/lib/utils';
import Link from 'next/link';
import { ArchiveCard } from './ArchiveCard';
import { ArchiveImage } from './ArchiveImage';

/** CSS columns 기반 masonry — JS 레이아웃 계산 없음. */
export function MasonryGrid({ items, priorityCount = 4 }: { items: Card[]; priorityCount?: number }) {
  return (
    <div className="masonry columns-2 md:columns-3 lg:columns-4 xl:columns-5">
      {items.map((c, i) => (
        <ArchiveCard key={c.id} card={c} priority={i < priorityCount} />
      ))}
    </div>
  );
}

export function EditorialGrid({ items }: { items: Card[] }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-14 md:grid-cols-2">
      {items.map((c, i) => (
        <ArchiveCard key={c.id} card={c} variant="editorial" priority={i < 2} className={i % 3 === 0 ? 'md:col-span-2' : ''} sizes={i % 3 === 0 ? '100vw' : '(min-width: 768px) 50vw, 100vw'} />
      ))}
    </div>
  );
}

export function ArchiveList({ items }: { items: Card[] }) {
  return (
    <ol className="border-t border-ink">
      {items.map((c) => (
        <li key={c.id} className="border-b border-line">
          <Link
            href={`/archive/${c.slug}`}
            className="group grid min-h-16 grid-cols-[56px_1fr] items-center gap-4 py-3 md:grid-cols-[96px_72px_1fr_160px_140px_110px]"
          >
            <span className="hidden font-mono text-xs text-muted md:block">{archiveNo(c.no)}</span>
            <ArchiveImage media={c.media} sizes="72px" className="aspect-square" fill />
            <span className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold group-hover:underline md:text-lg">{c.title}</span>
              <span className="font-mono text-[11px] text-muted md:hidden">{archiveNo(c.no)} · {c.format.name.toUpperCase()}</span>
            </span>
            <span className="hidden font-mono text-xs text-muted uppercase md:block">{c.format.name}</span>
            <span className="hidden truncate text-sm text-muted md:block">{c.creator ?? ''}</span>
            <span className="hidden text-right font-mono text-xs text-muted md:block">{formatDate(c.publishedAt)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
