import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { allFormats, allSubjects, getArchiveForEdit } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { ArchiveForm } from '@/components/admin/ArchiveForm';

export const metadata = { title: 'Edit' };

export default async function EditArchive({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole('editor');
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [a, formats, subjects] = await Promise.all([getArchiveForEdit(id), allFormats(), allSubjects()]);
  if (!a || a.deletedAt) notFound();
  const flash = sp.saved
    ? '만들었습니다. 계속 편집할 수 있습니다.'
    : sp.imported
      ? `URL에서 초안을 만들었습니다.${sp.noimage ? ' 대표 이미지는 받지 못했으니 직접 올려 주세요.' : ''} 이미지 대체 텍스트와 권리 상태를 확인한 뒤 공개하세요.`
      : undefined;
  return (
    <>
      <PageHead eyebrow="Archives / Edit" title={a.title} />
      <ArchiveForm key={a.id} initial={a} formats={formats} subjects={subjects} flash={flash} />
    </>
  );
}
