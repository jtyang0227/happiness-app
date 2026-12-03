import Link from 'next/link';
import { HeroSection } from '@/components/site/HeroSection';
import { SectionHead } from '@/components/site/SectionHead';
import { FormatNavigation } from '@/components/site/FormatNavigation';
import { RandomDiscovery } from '@/components/site/RandomDiscovery';
import { ArchiveCard } from '@/components/archive/ArchiveCard';
import { featuredArchives, formatsWithCount, publicCount, randomArchives, recentArchives } from '@/lib/queries/archives';
import { listCollections } from '@/lib/queries/collections';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [total, featured, formats, recent, collections, [random]] = await Promise.all([
    publicCount(),
    featuredArchives(3),
    formatsWithCount(),
    recentArchives(8),
    listCollections(6),
    randomArchives(1),
  ]);
  const [lead, ...picks] = featured;
  let n = 0;
  const no = () => String(++n).padStart(2, '0');

  return (
    <>
      <HeroSection total={total} />

      {lead ? (
        <section className="border-b border-line px-4 py-14 md:px-10 md:py-18">
          <SectionHead no={no()} title="Editor’s Selection" />
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 md:grid-cols-12">
            <ArchiveCard card={lead} variant="editorial" priority className="md:col-span-7" sizes="(min-width: 768px) 58vw, 100vw" />
            <div className="flex flex-col gap-10 md:col-span-4 md:col-start-9">
              {picks.map((p) => (
                <ArchiveCard key={p.id} card={p} sizes="(min-width: 768px) 33vw, 100vw" className="mb-0" />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="border-b border-line px-4 py-14 md:px-10 md:py-18">
        <SectionHead no={no()} title="Browse by Format" />
        <FormatNavigation formats={formats} />
      </section>

      {recent.length ? (
        <section className="border-b border-line px-4 py-14 md:px-10 md:py-18">
          <SectionHead no={no()} title="Recently Archived" href="/archive" />
          <div className="grid grid-cols-2 items-start gap-x-4 gap-y-2 md:gap-x-6 lg:grid-cols-4">
            {recent.map((c) => (
              <ArchiveCard key={c.id} card={c} sizes="(min-width: 1024px) 25vw, 50vw" />
            ))}
          </div>
        </section>
      ) : null}

      {collections.length ? (
        <section className="grid grid-cols-1 gap-x-6 gap-y-8 border-b border-line px-4 py-14 md:grid-cols-12 md:px-10 md:py-18">
          <div className="flex flex-col gap-4 md:col-span-4">
            <span className="font-mono text-[13px] text-muted">{no()}</span>
            <h2 className="text-[28px] font-extrabold tracking-[-0.03em] md:text-[40px]">Collections</h2>
            <p className="prose-kr text-[15px]">에디터가 하나의 주제로 엮은 자료 묶음.</p>
            <Link href="/collections" className="text-[13px] font-medium tracking-[0.08em] hover:underline">ALL COLLECTIONS →</Link>
          </div>
          <ol className="border-t border-ink md:col-span-8">
            {collections.map((c, i) => (
              <li key={c.id} className="border-b border-line">
                <Link href={`/collections/${c.slug}`} className="grid min-h-16 grid-cols-[40px_1fr_auto_24px] items-center gap-2 py-3 hover:bg-paper md:grid-cols-[56px_1fr_120px_24px]">
                  <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-lg font-medium tracking-[-0.01em] md:text-[22px]">{c.title}</span>
                  <span className="text-right font-mono text-xs text-muted">{c.count} items</span>
                  <span aria-hidden className="text-right">→</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <RandomDiscovery initial={random ?? null} no={no()} />
    </>
  );
}
