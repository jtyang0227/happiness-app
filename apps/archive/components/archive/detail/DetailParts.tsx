import Link from 'next/link';
import type { ArchiveDetail, Media } from '@/lib/types';
import { archiveNo, formatDate } from '@/lib/utils';
import { ArchiveImage } from '../ArchiveImage';

export function DetailHeader({ a, size = 'lg' }: { a: ArchiveDetail; size?: 'lg' | 'md' }) {
  return (
    <header className="flex flex-col gap-4">
      <p className="meta uppercase">
        {archiveNo(a.no)} · <Link href={`/archive?format=${a.format.slug}`} className="hover:underline">{a.format.name}</Link>
        {a.publishedAt ? ` · ${formatDate(a.publishedAt)}` : ''}
      </p>
      <h1 className={size === 'lg' ? 'text-[40px] leading-[0.98] font-extrabold tracking-[-0.04em] md:text-[72px]' : 'text-[32px] leading-tight font-extrabold tracking-[-0.03em] md:text-[48px]'}>
        {a.title}
      </h1>
      {a.creators.length ? <p className="text-base font-medium md:text-lg">{a.creators.map((c) => c.name).join(', ')}</p> : null}
      {a.description ? <p className="prose-kr max-w-2xl text-base md:text-[17px]">{a.description}</p> : null}
    </header>
  );
}

export function FactTable({ rows }: { rows: [string, string | undefined | null][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <dl className="grid grid-cols-[110px_1fr] border-t border-ink text-sm">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="border-b border-line py-2.5 font-mono text-xs text-muted uppercase">{k}</dt>
          <dd className="border-b border-line py-2.5 font-kr">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TaxonomyLinks({ a }: { a: ArchiveDetail }) {
  return (
    <div className="flex flex-col gap-5">
      {a.subjects.length ? (
        <div>
          <p className="eyebrow mb-2">Subject</p>
          <div className="flex flex-wrap gap-2">
            {a.subjects.map((s) => (
              <Link key={s.slug} href={`/archive?subject=${s.slug}`} className="border border-line px-2.5 py-1 text-xs tracking-[0.06em] uppercase hover:border-ink">
                {s.name}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
      {a.tags.length ? (
        <div>
          <p className="eyebrow mb-2">Tags</p>
          <div className="flex flex-wrap gap-2">
            {a.tags.map((t) => (
              <Link key={t.slug} href={`/archive?tags=${t.slug}`} className="px-1 py-1 text-sm underline-offset-4 hover:underline">
                #{t.name}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
      {a.collections.length ? (
        <div>
          <p className="eyebrow mb-2">In Collections</p>
          <ul className="flex flex-col gap-1">
            {a.collections.map((c) => (
              <li key={c.slug}>
                <Link href={`/collections/${c.slug}`} className="text-sm hover:underline">{c.title} →</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function Gallery({ media, skipFirst = true, cols = 2 }: { media: Media[]; skipFirst?: boolean; cols?: 2 | 3 }) {
  const list = skipFirst ? media.slice(1) : media;
  if (!list.length) return null;
  return (
    <div className={cols === 3 ? 'grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6' : 'grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6'}>
      {list.map((m) => (
        <ArchiveImage key={m.id} media={m} sizes={cols === 3 ? '(min-width: 768px) 33vw, 50vw' : '(min-width: 768px) 50vw, 100vw'} />
      ))}
    </div>
  );
}
