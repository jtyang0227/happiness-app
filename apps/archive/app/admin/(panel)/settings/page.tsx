import { requireRole } from '@/lib/auth';
import { settingsValues } from '@/lib/queries/admin';
import { PageHead } from '@/components/admin/ui';
import { SettingsForm } from '@/components/admin/SettingsForm';
import { PasswordForm } from '@/components/admin/UsersManager';
import { Forbidden } from '@/components/admin/Forbidden';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const me = await requireRole('editor');
  if (me.role !== 'admin') return <Forbidden title="Settings" />;
  const v = await settingsValues();
  return (
    <>
      <PageHead eyebrow="Site" title="Settings" />
      <SettingsForm values={{ contactEmail: v.contact_email ?? '', instagramUrl: v.instagram_url ?? '' }} />
      <section className="mt-12" aria-labelledby="h-pw">
        <h2 id="h-pw" className="eyebrow mb-3">My password</h2>
        <PasswordForm />
      </section>
    </>
  );
}
