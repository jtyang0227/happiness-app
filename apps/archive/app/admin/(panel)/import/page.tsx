import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { allFormats, recentImports } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { ImportPanel } from '@/components/admin/ImportPanel';
import { formatDate, archiveNo } from '@/lib/utils';

export const metadata = { title: 'URL Import' };

export default async function ImportPage() {
  await requireRole('editor');
  const [formats, jobs] = await Promise.all([allFormats(), recentImports(20)]);
  return (
    <>
      <PageHead eyebrow="Archives" title="URL Import" />
      <ImportPanel formats={formats} />
      <section className="mt-16" aria-labelledby="h-jobs">
        <h2 id="h-jobs" className="eyebrow mb-3">History</h2>
        {jobs.length ? (
          <div className="overflow-x-auto border-t border-ink">
            <table className="w-full min-w-[640px] text-left font-mono text-[12px]">
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} className="border-b border-line">
                    <td className="py-2 pr-3 text-muted">{formatDate(j.createdAt)}</td>
                    <td className="max-w-[360px] truncate py-2 pr-3">{j.title || j.url}</td>
                    <td className={`py-2 pr-3 ${j.status === 'failed' ? 'text-danger' : ''}`}>{j.status.toUpperCase()}</td>
                    <td className="py-2 text-right">
                      {j.archiveId ? <Link className="underline" href={`/admin/archives/${j.archiveId}/edit`}>{archiveNo(j.archiveNo ?? 0)}</Link> : j.error ? <span className="font-kr text-danger">{j.error}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="prose-kr border-t border-ink pt-4 text-sm">기록이 없습니다.</p>}
      </section>
    </>
  );
}
