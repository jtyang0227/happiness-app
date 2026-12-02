import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { adminCollections } from '@/lib/queries/admin';
import { PageHead, StatusBadge } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/utils';

export const metadata = { title: 'Collections' };

export default async function CollectionsAdmin() {
  await requireRole('editor');
  const list = await adminCollections();
  return (
    <>
      <PageHead eyebrow={`${list.length} collections`} title="Collections">
        <Button asChild size="sm"><Link href="/admin/collections/new">+ NEW COLLECTION</Link></Button>
      </PageHead>
      {list.length ? (
        <ul className="border-t border-ink">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 border-b border-line py-3">
              <span className="meta w-10">{c.sortOrder}</span>
              <Link href={`/admin/collections/${c.id}/edit`} className="min-w-0 flex-1 truncate font-kr text-[15px] hover:underline">{c.title}</Link>
              <span className="meta">{c.count} items</span>
              <span className="meta hidden sm:inline">{formatDate(c.updatedAt)}</span>
              <StatusBadge status={c.status} />
            </li>
          ))}
        </ul>
      ) : <p className="prose-kr border-t border-ink py-10">컬렉션이 없습니다.</p>}
    </>
  );
}
