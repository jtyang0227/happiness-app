import type { Metadata } from 'next';
import { parseArchiveParams, toQuery } from '@/lib/archive-params';
import { formatsWithCount, listArchives, popularTags, subjectsWithCount } from '@/lib/queries/archives';
import { ArchiveFilters, ArchiveSearchField, EmptyResults } from '@/components/archive/ArchiveFilters';
import { ArchiveResults } from '@/components/archive/ArchiveResults';

export const dynamic = 'force-dynamic';

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const p = parseArchiveParams(await searchParams);
  const bits = [p.format, p.subject, ...p.tags].filter(Boolean).join(' · ');
  return {
    title: bits ? `Archive — ${bits}` : 'Archive',
    description: '형식·주제·태그로 찾아보는 HAPPINESS 아카이브 전체 목록.',
    alternates: { canonical: '/archive' },
  };
}

export default async function ArchivePage({ searchParams }: { searchParams: SP }) {
  const params = parseArchiveParams(await searchParams);
  const [formats, subjects, tags, result] = await Promise.all([
    formatsWithCount(),
    subjectsWithCount(),
    popularTags(30),
    listArchives({ ...params, limit: 30 }),
  ]);
  const query = toQuery({ ...params, view: undefined });

  return (
    <>
      <section className="flex flex-col gap-6 px-4 pt-8 pb-5 md:flex-row md:items-end md:justify-between md:gap-10 md:px-10 md:pt-14 md:pb-6">
        <div className="flex items-baseline gap-3 md:gap-4">
          <h1 className="text-[52px] leading-[0.9] font-extrabold tracking-[-0.05em] md:text-[96px]">ARCHIVE</h1>
          <span className="font-mono text-xs text-muted md:text-sm">{result.total} items</span>
        </div>
        <ArchiveSearchField params={params} className="w-full md:w-[400px]" />
      </section>
      <ArchiveFilters params={params} formats={formats} subjects={subjects} tags={tags} />
      <div className="px-4 pt-6 pb-16 md:px-10">
        {result.items.length ? (
          <ArchiveResults key={query} initial={result.items} total={result.total} query={query} view={params.view} />
        ) : (
          <EmptyResults onClearHref="/archive" />
        )}
      </div>
    </>
  );
}
