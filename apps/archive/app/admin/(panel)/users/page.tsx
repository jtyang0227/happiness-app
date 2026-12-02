import { requireRole } from '@/lib/auth';
import { listUsers } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { PasswordForm, UsersManager } from '@/components/admin/UsersManager';
import { Forbidden } from '@/components/admin/Forbidden';

export const metadata = { title: 'Users & Roles' };

export default async function UsersPage() {
  const me = await requireRole('editor');
  if (me.role !== 'admin') return <Forbidden title="Users & Roles" />;
  return (
    <>
      <PageHead eyebrow="Access" title="Users & Roles" />
      <UsersManager users={await listUsers()} meId={me.id} />
      <section className="mt-12" aria-labelledby="h-pw">
        <h2 id="h-pw" className="eyebrow mb-3">My password</h2>
        <PasswordForm />
      </section>
    </>
  );
}
