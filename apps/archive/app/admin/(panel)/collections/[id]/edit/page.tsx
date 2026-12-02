import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { archivePickList, getCollectionForEdit } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { CollectionForm } from '@/components/admin/CollectionForm';

export const metadata = { title: 'Edit Collection' };

export default async function EditCollection({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole('editor');
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [co, pick] = await Promise.all([getCollectionForEdit(id), archivePickList()]);
  if (!co) notFound();
  return (
    <>
      <PageHead eyebrow="Collections / Edit" title={co.title} />
      <CollectionForm key={co.id} initial={co} pick={pick} flash={sp.saved ? '만들었습니다.' : undefined} />
    </>
  );
}
