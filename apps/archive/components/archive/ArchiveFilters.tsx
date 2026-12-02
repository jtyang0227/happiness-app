'use client';
import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutGrid, Rows3, List, X } from 'lucide-react';
import { toQuery, type ArchiveParams } from '@/lib/archive-params';
import type { Taxon, ViewMode, SortMode } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';

const SORT_LABEL: Record<SortMode, string> = { latest: 'LATEST', oldest: 'OLDEST', title: 'A–Z', number: 'No.' };
const VIEWS: { v: ViewMode; label: string; Icon: typeof LayoutGrid }[] = [
  { v: 'masonry', label: 'Masonry 보기', Icon: LayoutGrid },
  { v: 'editorial', label: 'Editorial 보기', Icon: Rows3 },
  { v: 'list', label: 'List 보기', Icon: List },
];

function useNavigate(params: ArchiveParams) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = React.useTransition();
  const go = React.useCallback(
    (patch: Partial<ArchiveParams>) => {
      const qs = toQuery({ ...params, ...patch });
      start(() => router.replace(qs ? `${path}?${qs}` : path, { scroll: false }));
    },
    [params, path, router],
  );
  return { go, pending };
}

function Chip({ on, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        'h-9 shrink-0 border px-3.5 text-xs font-medium tracking-[0.08em] uppercase',
        on ? 'border-ink bg-ink text-ivory' : 'border-line hover:border-ink',
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function ArchiveSearchField({ params, className }: { params: ArchiveParams; className?: string }) {
  const { go } = useNavigate(params);
  const [q, setQ] = React.useState(params.q ?? '');
  const [seen, setSeen] = React.useState(params.q);
  if (seen !== params.q) {
    // 주소가 바뀌면(뒤로 가기·필터 지우기) 입력란도 맞춘다 — 렌더 중 상태 조정 패턴.
    setSeen(params.q);
    setQ(params.q ?? '');
  }
  return (
    <form
      role="search"
      className={cn('flex h-12 items-center gap-2.5 border-b-2 border-ink', className)}
      onSubmit={(e) => {
        e.preventDefault();
        go({ q: q.trim() || undefined });
      }}
    >
      <label htmlFor="archive-q" className="sr-only">아카이브 검색</label>
      <input
        id="archive-q"
        type="search"
        value={q}
        maxLength={100}
        onChange={(e) => setQ(e.target.value)}
        placeholder="제목, 태그, 제작자, 출처 검색"
        className="min-w-0 flex-1 bg-transparent font-kr text-[15px] outline-none placeholder:text-muted"
      />
      <button type="submit" className="h-11 text-xs font-semibold tracking-[0.08em]">SEARCH</button>
    </form>
  );
}

export function ArchiveFilters({
  params,
  formats,
  subjects,
  tags,
}: {
  params: ArchiveParams;
  formats: Taxon[];
  subjects: Taxon[];
  tags: Taxon[];
}) {
  const { go, pending } = useNavigate(params);
  const toggleTag = (slug: string) =>
    go({ tags: params.tags.includes(slug) ? params.tags.filter((t) => t !== slug) : [...params.tags, slug].slice(0, 5) });

  const active: { label: string; clear: () => void }[] = [];
  if (params.q) active.push({ label: `“${params.q}”`, clear: () => go({ q: undefined }) });
  if (params.subject) active.push({ label: subjects.find((s) => s.slug === params.subject)?.name ?? params.subject, clear: () => go({ subject: undefined }) });
  for (const t of params.tags) active.push({ label: `#${t}`, clear: () => toggleTag(t) });
  if (params.from) active.push({ label: `${params.from}~`, clear: () => go({ from: undefined }) });

  const panel = (
    <div className="flex flex-col gap-8 p-4">
      <fieldset>
        <legend className="eyebrow mb-3">Format</legend>
        <div className="flex flex-wrap gap-2">
          <Chip on={!params.format} onClick={() => go({ format: undefined })}>All</Chip>
          {formats.map((f) => (
            <Chip key={f.slug} on={params.format === f.slug} onClick={() => go({ format: f.slug })}>{f.name}</Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Subject</legend>
        <div className="flex flex-wrap gap-2">
          <Chip on={!params.subject} onClick={() => go({ subject: undefined })}>All</Chip>
          {subjects.map((s) => (
            <Chip key={s.slug} on={params.subject === s.slug} onClick={() => go({ subject: s.slug })}>{s.name}</Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Tags (최대 5개)</legend>
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <Chip key={t.slug} on={params.tags.includes(t.slug)} onClick={() => toggleTag(t.slug)}>#{t.name}</Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Sort</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(SORT_LABEL) as SortMode[]).map((s) => (
            <Chip key={s} on={params.sort === s} onClick={() => go({ sort: s })}>{SORT_LABEL[s]}</Chip>
          ))}
        </div>
      </fieldset>
    </div>
  );

  return (
    <div className="sticky top-14 z-30 border-y border-line bg-ivory md:top-[72px]" aria-busy={pending}>
      <div className="flex items-center justify-between gap-4 px-4 py-2 md:px-10 md:py-3">
        <div role="group" aria-label="형식 필터" className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 [scrollbar-width:none]">
          <Chip on={!params.format} onClick={() => go({ format: undefined })}>All</Chip>
          {formats.map((f) => (
            <Chip key={f.slug} on={params.format === f.slug} onClick={() => go({ format: f.slug })}>
              {f.name}
            </Chip>
          ))}
        </div>
        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          <label className="sr-only" htmlFor="f-subject">주제</label>
          <select
            id="f-subject"
            value={params.subject ?? ''}
            onChange={(e) => go({ subject: e.target.value || undefined })}
            className="h-9 border border-line bg-transparent px-3 text-xs font-medium tracking-[0.08em] uppercase hover:border-ink"
          >
            <option value="">SUBJECT: ALL</option>
            {subjects.map((s) => (
              <option key={s.slug} value={s.slug}>{s.name}</option>
            ))}
          </select>
          <Sheet>
            <SheetTrigger asChild>
              <button type="button" className="h-9 border border-line px-3.5 text-xs font-medium tracking-[0.08em] hover:border-ink">
                TAGS{params.tags.length ? ` (${params.tags.length})` : ''} ▾
              </button>
            </SheetTrigger>
            <SheetContent title="TAGS">
              <div className="flex flex-wrap gap-2 p-4">
                {tags.map((t) => (
                  <Chip key={t.slug} on={params.tags.includes(t.slug)} onClick={() => toggleTag(t.slug)}>
                    #{t.name} <span className="ml-1 font-mono text-[10px] opacity-60">{t.count}</span>
                  </Chip>
                ))}
              </div>
            </SheetContent>
          </Sheet>
          <label className="sr-only" htmlFor="f-sort">정렬</label>
          <select
            id="f-sort"
            value={params.sort}
            onChange={(e) => go({ sort: e.target.value as SortMode })}
            className="h-9 border border-line bg-transparent px-3 text-xs font-medium tracking-[0.08em] hover:border-ink"
          >
            {(Object.keys(SORT_LABEL) as SortMode[]).map((s) => (
              <option key={s} value={s}>SORT: {SORT_LABEL[s]}</option>
            ))}
          </select>
          <span className="h-6 w-px bg-line" aria-hidden />
          <ViewToggle params={params} go={go} />
        </div>
        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          <Sheet>
            <SheetTrigger asChild>
              <button type="button" className="h-9 border border-ink px-3 text-xs font-medium tracking-[0.08em]">
                FILTER{active.length ? ` (${active.length})` : ''}
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" title="FILTER · SORT">{panel}</SheetContent>
          </Sheet>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 md:px-10 lg:hidden">
        <span className="meta">VIEW</span>
        <ViewToggle params={params} go={go} />
      </div>
      {active.length ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2 md:px-10">
          <span className="meta">FILTERED BY</span>
          {active.map((a) => (
            <button key={a.label} type="button" onClick={a.clear} className="flex h-8 items-center gap-1 bg-paper px-2.5 text-xs" aria-label={`${a.label} 필터 지우기`}>
              {a.label} <X size={12} aria-hidden />
            </button>
          ))}
          <button type="button" onClick={() => go({ q: undefined, subject: undefined, tags: [], from: undefined, format: undefined })} className="h-8 px-2 text-xs underline underline-offset-4">
            모두 지우기
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ViewToggle({ params, go }: { params: ArchiveParams; go: (p: Partial<ArchiveParams>) => void }) {
  return (
    <div role="group" aria-label="보기 방식" className="flex">
      {VIEWS.map(({ v, label, Icon }) => (
        <button
          key={v}
          type="button"
          aria-pressed={params.view === v}
          aria-label={label}
          title={label}
          onClick={() => go({ view: v })}
          className={cn('grid h-9 w-10 place-items-center border', params.view === v ? 'border-ink bg-ink text-ivory' : 'border-line hover:border-ink')}
        >
          <Icon size={16} aria-hidden />
        </button>
      ))}
    </div>
  );
}

export function EmptyResults({ onClearHref }: { onClearHref: string }) {
  return (
    <div className="flex flex-col items-start gap-4 border-t border-ink py-16">
      <p className="text-3xl font-extrabold tracking-[-0.03em] md:text-5xl">Nothing here — yet.</p>
      <p className="prose-kr text-[15px]">조건에 맞는 자료가 없습니다. 필터를 줄이거나 다른 검색어를 써 보세요.</p>
      <Button asChild variant="outline">
        <a href={onClearHref}>필터 지우기</a>
      </Button>
    </div>
  );
}
