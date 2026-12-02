import type { Metadata } from 'next';
import Link from 'next/link';
import { parseArchiveParams, toQuery } from '@/lib/archive-params';
import { formatsWithCount, listArchives, popularTags, subjectsWithCount } from '@/lib/queries/archives';
import { searchCollections } from '@/lib/queries/collections';
import { ArchiveFilters, ArchiveSearchField } from '@/components/archive/ArchiveFilters';
import { ArchiveResults } from '@/components/archive/ArchiveResults';
import { CollectionCard } from '@/components/collection/CollectionCard';

export const dynamic = 'force-dynamic';
type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const p = parseArchiveParams(await searchParams);
  return { title: p.q ? `Search — ${p.q}` : 'Search', robots: { index: false } };
}

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const params = parseArchiveParams(await searchParams);
  const [formats, subjects, tags] = await Promise.all([formatsWithCount(), subjectsWithCount(), popularTags(30)]);
  const [result, cols] = params.q || params.tags.length || params.subject || params.format
    ? await Promise.all([listArchives({ ...params, limit: 30 }), params.q ? searchCollections(params.q) : Promise.resolve([])])
    : [null, []];
  const query = toQuery({ ...params, view: undefined });

  return (
    <>
      <section className="flex flex-col gap-6 px-4 pt-8 pb-5 md:px-10 md:pt-14">
        <h1 className="text-[52px] leading-[0.9] font-extrabold tracking-[-0.05em] md:text-[96px]">SEARCH</h1>
        <ArchiveSearchField params={params} className="w-full max-w-3xl" />
        {result ? (
          <p className="meta" aria-live="polite">
            {params.q ? `“${params.q}” — ` : ''}{result.total} ARCHIVES{cols.length ? ` · ${cols.length} COLLECTIONS` : ''}
          </p>
        ) : null}
      </section>
      {result ? <ArchiveFilters params={params} formats={formats} subjects={subjects} tags={tags} /> : null}
      <div className="px-4 pt-6 pb-16 md:px-10">
        {!result ? (
          <SuggestedTags tags={tags} />
        ) : result.items.length || cols.length ? (
          <>
            {cols.length ? (
              <section className="mb-14 border-b border-line pb-14">
                <h2 className="eyebrow mb-6">Collections</h2>
                <div className="grid grid-cols-1 gap-x-6 gap-y-12 md:grid-cols-3">
                  {cols.map((c) => <CollectionCard key={c.id} c={c} />)}
                </div>
              </section>
            ) : null}
            {result.items.length ? <ArchiveResults key={query} initial={result.items} total={result.total} query={query} view={params.view} /> : null}
          </>
        ) : (
          <div className="flex flex-col gap-8 border-t border-ink py-14">
            <p className="text-3xl font-extrabold tracking-[-0.03em] md:text-5xl">No results.</p>
            <p className="prose-kr">다른 단어로 찾아보거나, 아래 태그에서 시작해 보세요.</p>
            <SuggestedTags tags={tags} />
          </div>
        )}
      </div>
    </>
  );
}

function SuggestedTags({ tags }: { tags: { slug: string; name: string; count?: number }[] }) {
  return (
    <div>
      <p className="eyebrow mb-4">Popular tags</p>
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => (
          <Link key={t.slug} href={`/search?tags=${t.slug}`} className="border border-line px-3 py-2 text-sm hover:border-ink">
            #{t.name} <span className="font-mono text-[11px] text-muted">{t.count}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
