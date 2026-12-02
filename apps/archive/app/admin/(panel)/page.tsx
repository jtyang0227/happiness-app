import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { adminListArchives, dashboardStats, recentAudit, recentImports } from '@/lib/queries/admin';
import { archiveNo, formatDate } from '@/lib/utils';
import { PageHead, StatusBadge } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard() {
  await requireRole('editor');
  const [stats, recent, imports, logs] = await Promise.all([dashboardStats(), adminListArchives({ tab: 'all', limit: 8 }), recentImports(6), recentAudit(10)]);
  const cards = [
    { label: 'Published', value: stats.published, href: '/admin/archives?tab=published' },
    { label: 'Drafts', value: stats.drafts, href: '/admin/archives?tab=draft' },
    { label: 'Imports waiting', value: stats.imports_waiting, href: '/admin/import' },
    { label: 'Rights unknown', value: stats.rights_unknown, href: '/admin/archives?tab=all', warn: stats.rights_unknown > 0 },
  ];
  return (
    <>
      <PageHead eyebrow={`${stats.total} archives · ${stats.collections} collections`} title="Dashboard">
        <Button asChild variant="outline" size="sm"><Link href="/admin/import">URL IMPORT</Link></Button>
        <Button asChild size="sm"><Link href="/admin/archives/new">+ ADD NEW</Link></Button>
      </PageHead>
      <section aria-label="요약" className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.label} href={c.href} className="flex flex-col gap-3 bg-ivory p-5 hover:bg-paper">
            <span className="eyebrow">{c.label}</span>
            <span className={`text-4xl font-extrabold tracking-[-0.03em] ${c.warn ? 'text-danger' : ''}`}>{c.value}</span>
          </Link>
        ))}
      </section>

      <div className="mt-12 grid grid-cols-1 gap-12 xl:grid-cols-12">
        <section className="xl:col-span-7" aria-labelledby="h-recent">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="h-recent" className="eyebrow">Recently edited</h2>
            <Link href="/admin/archives" className="text-xs underline underline-offset-4">전체 보기</Link>
          </div>
          <ul className="border-t border-ink">
            {recent.items.map((a) => (
              <li key={a.id} className="flex items-center gap-4 border-b border-line py-3">
                <span className="meta w-16 shrink-0">{archiveNo(a.no)}</span>
                <Link href={`/admin/archives/${a.id}/edit`} className="min-w-0 flex-1 truncate font-kr text-[15px] hover:underline">{a.title}</Link>
                <span className="meta hidden sm:inline">{formatDate(a.updatedAt)}</span>
                <StatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        </section>
        <section className="xl:col-span-5" aria-labelledby="h-imports">
          <h2 id="h-imports" className="eyebrow mb-3">Recent imports</h2>
          {imports.length ? (
            <ul className="border-t border-ink">
              {imports.map((j) => (
                <li key={j.id} className="border-b border-line py-3">
                  {j.title ? <p className="truncate font-kr text-sm">{j.title}</p> : null}
                  <p className="meta mt-1 flex justify-between gap-2">
                    <span className="truncate">{j.url}</span>
                    <span className={j.status === 'failed' ? 'text-danger' : ''}>{j.status.toUpperCase()}</span>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="prose-kr border-t border-ink pt-4 text-sm">아직 가져온 URL이 없습니다.</p>
          )}
          <h2 className="eyebrow mt-10 mb-3">Activity</h2>
          <ul className="border-t border-ink">
            {logs.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 border-b border-line py-2 font-mono text-[12px]">
                <span className="truncate">{l.who} · {l.action}</span>
                <span className="shrink-0 text-muted">{formatDate(l.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
