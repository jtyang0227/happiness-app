import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { mediaLibrary } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { MediaGrid } from '@/components/admin/MediaGrid';
import { cn } from '@/lib/utils';

export const metadata = { title: 'Media Library' };

export default async function MediaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireRole('editor');
  const sp = await searchParams;
  const filter = sp.filter === 'unattached' ? 'unattached' : 'all';
  const page = Math.max(Number(sp.page) || 1, 1);
  const items = await mediaLibrary({ filter, offset: (page - 1) * 96 });
  return (
    <>
      <PageHead eyebrow="Assets" title="Media Library" />
      <nav aria-label="필터" className="mb-6 flex gap-1">
        {(['all', 'unattached'] as const).map((f) => (
          <Link key={f} href={f === 'all' ? '/admin/media' : '/admin/media?filter=unattached'} aria-current={filter === f ? 'page' : undefined}
            className={cn('h-9 border px-3 text-xs leading-9 font-medium tracking-[0.06em] uppercase', filter === f ? 'border-ink bg-ink text-ivory' : 'border-line hover:border-ink')}>
            {f === 'all' ? 'All' : 'Unattached'}
          </Link>
        ))}
      </nav>
      <p className="meta mb-4">이미지는 자료 편집 화면에서 올립니다. 자료에서 뺀 이미지는 여기 “Unattached”에 남습니다.</p>
      <MediaGrid items={items} canDelete={user.role === 'admin'} />
      <nav aria-label="페이지" className="mt-8 flex gap-4 font-mono text-xs">
        {page > 1 ? <Link className="underline" href={`/admin/media?${new URLSearchParams({ ...(filter === 'unattached' ? { filter } : {}), page: String(page - 1) })}`}>← PREV</Link> : null}
        {items.length === 96 ? <Link className="underline" href={`/admin/media?${new URLSearchParams({ ...(filter === 'unattached' ? { filter } : {}), page: String(page + 1) })}`}>NEXT →</Link> : null}
      </nav>
    </>
  );
}
