import type { ArchiveDetail } from '@/lib/types';
import { hostOf, safeHref } from '@/lib/safe-url';
import { ArchiveImage } from '../ArchiveImage';
import { SourceInformation } from '../SourceInformation';
import { DetailHeader, FactTable, Gallery, TaxonomyLinks } from './DetailParts';

/** 형식별 상세 레이아웃 6종. 공통: 헤더·분류·출처, 형식마다 이미지 비중과 정보 표가 다르다. */
export function FormatDetail({ a }: { a: ArchiveDetail }) {
  const c = a.content;
  const hero = a.gallery[0] ?? a.media;
  const side = (
    <aside className="flex flex-col gap-10">
      <TaxonomyLinks a={a} />
      <SourceInformation source={a.source} sourceUrl={a.sourceUrl} />
    </aside>
  );

  switch (a.format.slug) {
    case 'text':
      return (
        <article className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 py-10 md:grid-cols-12 md:px-10 md:py-16">
          <div className="md:col-span-8">
            <DetailHeader a={a} size="md" />
            <div className="mt-8"><FactTable rows={[['Author', c.author], ['Published in', c.publication]]} /></div>
            {c.body ? (
              <div className="mt-10 border-t border-line pt-10 font-kr text-[17px] leading-[1.9] whitespace-pre-line text-body md:text-lg">{c.body}</div>
            ) : null}
            {hero ? <div className="mt-12"><ArchiveImage media={hero} sizes="(min-width: 768px) 60vw, 100vw" /></div> : null}
          </div>
          <div className="md:col-span-3 md:col-start-10">{side}</div>
        </article>
      );

    case 'website': {
      const visit = safeHref(c.url ?? a.sourceUrl);
      return (
        <article className="px-4 py-10 md:px-10 md:py-16">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-8"><DetailHeader a={a} /></div>
            {visit ? (
              <div className="md:col-span-4 md:self-end md:text-right">
                <a href={visit} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-13 items-center bg-ink px-7 text-sm font-semibold tracking-[0.08em] text-ivory hover:bg-[#2B2A28]">
                  VISIT {hostOf(visit).toUpperCase()} ↗
                </a>
              </div>
            ) : null}
          </div>
          <figure className="mt-10 border border-ink bg-paper">
            <div className="flex h-9 items-center gap-2 border-b border-ink px-3" aria-hidden>
              <span className="h-2.5 w-2.5 rounded-full border border-ink" /><span className="h-2.5 w-2.5 rounded-full border border-ink" />
              <span className="ml-3 font-mono text-[11px] text-muted">{hostOf(visit) || c.site_name}</span>
            </div>
            <ArchiveImage media={hero} sizes="100vw" priority />
          </figure>
          <div className="mt-12 grid grid-cols-1 gap-12 md:grid-cols-12">
            <div className="md:col-span-7"><FactTable rows={[['Site', c.site_name], ['URL', hostOf(visit)]]} /><div className="mt-10"><Gallery media={a.gallery} /></div></div>
            <div className="md:col-span-4 md:col-start-9">{side}</div>
          </div>
        </article>
      );
    }

    case 'book':
      return (
        <article className="grid grid-cols-1 gap-12 px-4 py-10 md:grid-cols-12 md:px-10 md:py-16">
          <div className="md:col-span-5 lg:col-span-4">
            <div className="bg-[#E8E4DC] p-6 md:p-10"><ArchiveImage media={hero} sizes="(min-width: 768px) 33vw, 100vw" priority /></div>
            <div className="mt-6"><Gallery media={a.gallery} cols={3} /></div>
          </div>
          <div className="flex flex-col gap-10 md:col-span-6 md:col-start-7 lg:col-start-6 lg:col-span-7">
            <DetailHeader a={a} size="md" />
            <FactTable rows={[['Author', c.author], ['Publisher', c.publisher], ['Year', c.year], ['ISBN', c.isbn], ['Pages', c.pages]]} />
            {side}
          </div>
        </article>
      );

    case 'object':
      return (
        <article className="px-4 py-10 md:px-10 md:py-16">
          <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
            <div className="md:col-span-7">
              <div className="bg-[#E8E4DC]"><ArchiveImage media={hero} sizes="(min-width: 768px) 58vw, 100vw" priority /></div>
              <div className="mt-6"><Gallery media={a.gallery} /></div>
            </div>
            <div className="flex flex-col gap-10 md:sticky md:top-28 md:col-span-4 md:col-start-9 md:self-start">
              <DetailHeader a={a} size="md" />
              <FactTable rows={[['Brand', c.brand], ['Maker', c.maker], ['Material', c.material], ['Year', c.year]]} />
              {side}
            </div>
          </div>
        </article>
      );

    case 'space':
      return (
        <article className="pb-10 md:pb-16">
          <ArchiveImage media={hero} sizes="100vw" priority className="max-h-[78vh]" />
          <div className="grid grid-cols-1 gap-12 px-4 pt-10 md:grid-cols-12 md:px-10 md:pt-14">
            <div className="md:col-span-7"><DetailHeader a={a} /></div>
            <div className="md:col-span-4 md:col-start-9"><FactTable rows={[['Architect', c.architect], ['Location', c.location], ['Year', c.year]]} /></div>
          </div>
          <div className="mt-12 grid grid-cols-1 gap-12 px-4 md:grid-cols-12 md:px-10">
            <div className="md:col-span-8"><Gallery media={a.gallery} /></div>
            <div className="md:col-span-3 md:col-start-10">{side}</div>
          </div>
        </article>
      );

    case 'image':
    default:
      return (
        <article className="px-4 py-10 md:px-10 md:py-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <ArchiveImage media={hero} sizes="(min-width: 1024px) 66vw, 100vw" priority />
              <div className="mt-6"><Gallery media={a.gallery} /></div>
            </div>
            <div className="flex flex-col gap-10 lg:sticky lg:top-28 lg:col-span-4 lg:self-start">
              <DetailHeader a={a} size="md" />
              <FactTable rows={[['Photographer', c.photographer], ['Year', c.year]]} />
              {side}
            </div>
          </div>
        </article>
      );
  }
}
