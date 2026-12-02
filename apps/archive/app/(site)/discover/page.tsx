import type { Metadata } from 'next';
import { featuredArchives, randomArchives, relatedArchives } from '@/lib/queries/archives';
import { RandomDiscovery } from '@/components/site/RandomDiscovery';
import { SectionHead } from '@/components/site/SectionHead';
import { MasonryGrid } from '@/components/archive/Grids';
import { ArchiveCard } from '@/components/archive/ArchiveCard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Discover', description: '찾지 않았던 자료를 만나는 곳 — 랜덤, 연결된 자료, 에디터의 선택.' };

export default async function DiscoverPage() {
  const [[seed], picks, wander] = await Promise.all([randomArchives(1), featuredArchives(4), randomArchives(10)]);
  const connected = seed ? await relatedArchives(seed.id, 8) : [];
  return (
    <>
      <section className="border-b border-line px-4 pt-8 pb-10 md:px-10 md:pt-14 md:pb-14">
        <h1 className="text-[52px] leading-[0.9] font-extrabold tracking-[-0.05em] md:text-[96px]">DISCOVER</h1>
        <p className="prose-kr mt-6 max-w-xl text-base">검색하지 않으면 만나지 못했을 자료. 열 때마다 다른 자료와 그 자료에 연결된 것들을 보여 줍니다.</p>
      </section>
      <div className="border-b border-line">
        <RandomDiscovery initial={seed ?? null} no="01" />
      </div>
      {seed && connected.length ? (
        <section className="border-b border-line px-4 py-14 md:px-10 md:py-18">
          <SectionHead no="02" title={`Connected to “${seed.title}”`} />
          <div className="grid grid-cols-2 items-start gap-x-4 md:grid-cols-4 md:gap-x-6">
            {connected.map((c) => <ArchiveCard key={c.id} card={c} sizes="(min-width: 768px) 25vw, 50vw" />)}
          </div>
        </section>
      ) : null}
      {picks.length ? (
        <section className="border-b border-line px-4 py-14 md:px-10 md:py-18">
          <SectionHead no="03" title="Editor’s Pick" />
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 md:grid-cols-2">
            {picks.map((c) => <ArchiveCard key={c.id} card={c} variant="editorial" sizes="(min-width: 768px) 50vw, 100vw" />)}
          </div>
        </section>
      ) : null}
      <section className="px-4 py-14 md:px-10 md:py-18">
        <SectionHead no="04" title="Wander" href="/archive" linkLabel="ALL ARCHIVE →" />
        <MasonryGrid items={wander} priorityCount={0} />
      </section>
    </>
  );
}
