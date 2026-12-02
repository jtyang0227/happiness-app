import { requireRole } from '@/lib/auth';
import { archivePickList } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { CollectionForm } from '@/components/admin/CollectionForm';

export const metadata = { title: 'New Collection' };

export default async function NewCollection() {
  await requireRole('editor');
  return (
    <>
      <PageHead eyebrow="Collections" title="New Collection" />
      <CollectionForm initial={null} pick={await archivePickList()} />
    </>
  );
}
