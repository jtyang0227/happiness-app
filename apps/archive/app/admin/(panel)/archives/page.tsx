import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { adminListArchives } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { ArchiveTable } from '@/components/admin/ArchiveTable';
import { cn } from '@/lib/utils';

export const metadata = { title: 'Archives' };
const TABS = [
  ['all', 'All'],
  ['published', 'Published'],
  ['draft', 'Draft'],
  ['archived', 'Archived'],
  ['trash', 'Trash'],
] as const;
type Tab = (typeof TABS)[number][0];

export default async function ArchivesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole('editor');
  const sp = await searchParams;
  const tab = (TABS.find(([k]) => k === sp.tab)?.[0] ?? 'all') as Tab;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 100) : '';
  const page = Math.max(Number(sp.page) || 1, 1);
  const { items, total, limit } = await adminListArchives({ tab, q, offset: (page - 1) * 50, limit: 50 });
  const pages = Math.max(Math.ceil(total / limit), 1);
  const href = (p: Partial<{ tab: string; q: string; page: number }>) => {
    const u = new URLSearchParams();
    const t = p.tab ?? tab;
    if (t !== 'all') u.set('tab', t);
    const qq = p.q ?? q;
    if (qq) u.set('q', qq);
    if (p.page && p.page > 1) u.set('page', String(p.page));
    const s = u.toString();
    return s ? `/admin/archives?${s}` : '/admin/archives';
  };
  return (
    <>
      <PageHead eyebrow={`${total} items`} title="Archives">
        <Button asChild size="sm"><Link href="/admin/archives/new">+ ADD NEW</Link></Button>
      </PageHead>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <nav aria-label="상태" className="flex gap-1 overflow-x-auto">
          {TABS.map(([k, label]) => (
            <Link key={k} href={href({ tab: k, page: 1 })} aria-current={tab === k ? 'page' : undefined}
              className={cn('h-9 shrink-0 border px-3 text-xs leading-9 font-medium tracking-[0.06em] uppercase', tab === k ? 'border-ink bg-ink text-ivory' : 'border-line hover:border-ink')}>
              {label}
            </Link>
          ))}
        </nav>
        <form role="search" action="/admin/archives" className="flex h-9 items-center border border-line focus-within:border-ink">
          {tab !== 'all' ? <input type="hidden" name="tab" value={tab} /> : null}
          <label htmlFor="admin-q" className="sr-only">자료 검색</label>
          <input id="admin-q" name="q" defaultValue={q} placeholder="제목·태그·번호" className="h-full w-48 bg-transparent px-3 font-kr text-sm outline-none" />
          <button className="h-full px-3 text-xs font-semibold tracking-[0.06em]">SEARCH</button>
        </form>
      </div>
      <ArchiveTable items={items} trash={tab === 'trash'} />
      {pages > 1 ? (
        <nav aria-label="페이지" className="mt-8 flex items-center gap-3 font-mono text-xs">
          {page > 1 ? <Link href={href({ page: page - 1 })} className="underline">← PREV</Link> : null}
          <span>{page} / {pages}</span>
          {page < pages ? <Link href={href({ page: page + 1 })} className="underline">NEXT →</Link> : null}
        </nav>
      ) : null}
    </>
  );
}
