import { requireRole } from '@/lib/auth';
import { allSubjects } from '@/lib/queries/admin';
import { formatsWithCount } from '@/lib/queries/archives';
import { PageHead } from '@/components/admin/ui';
import { TaxonomyManager } from '@/components/admin/TaxonomyManager';

export const metadata = { title: 'Categories' };

export default async function Categories() {
  const user = await requireRole('editor');
  const [formats, subjects] = await Promise.all([formatsWithCount(), allSubjects()]);
  return (
    <>
      <PageHead eyebrow="Taxonomy" title="Categories" />
      <section aria-labelledby="h-formats" className="mb-14">
        <h2 id="h-formats" className="eyebrow mb-1">Formats</h2>
        <p className="meta mb-3">형식 6종은 상세 화면 레이아웃과 연결돼 있어 고정입니다(공개 자료 수).</p>
        <ul className="grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
          {formats.map((f) => (
            <li key={f.slug} className="bg-ivory p-4"><p className="font-semibold tracking-[0.06em]">{f.name}</p><p className="meta mt-1">{f.count}</p></li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="h-subjects">
        <h2 id="h-subjects" className="eyebrow mb-3">Subjects</h2>
        <TaxonomyManager kind="subjects" rows={subjects} canDelete={user.role === 'admin'} />
      </section>
    </>
  );
}
