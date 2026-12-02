import { requireRole } from '@/lib/auth';
import { allTags } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { TaxonomyManager } from '@/components/admin/TaxonomyManager';

export const metadata = { title: 'Tags' };

export default async function Tags() {
  const user = await requireRole('editor');
  return (
    <>
      <PageHead eyebrow="Taxonomy" title="Tags" />
      <TaxonomyManager kind="tags" rows={await allTags()} canDelete={user.role === 'admin'} />
    </>
  );
}
