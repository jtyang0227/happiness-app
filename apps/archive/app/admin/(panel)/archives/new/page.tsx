import { requireRole } from '@/lib/auth';
import { allFormats, allSubjects } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { ArchiveForm } from '@/components/admin/ArchiveForm';

export const metadata = { title: 'Add New' };

export default async function NewArchive() {
  await requireRole('editor');
  const [formats, subjects] = await Promise.all([allFormats(), allSubjects()]);
  return (
    <>
      <PageHead eyebrow="Archives" title="Add New" />
      <ArchiveForm initial={null} formats={formats} subjects={subjects} />
    </>
  );
}
