import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { needsSetup } from '@/lib/actions/setup';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Admin Login', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentUser()) redirect('/admin');
  if (await needsSetup()) redirect('/admin/setup');
  return (
    <main className="grid min-h-dvh place-items-center bg-ivory px-4">
      <div className="w-full max-w-sm">
        <p className="eyebrow mb-3">Archive CMS</p>
        <h1 className="mb-10 text-4xl font-extrabold tracking-[-0.03em]">HAPPINESS</h1>
        <LoginForm />
        <p className="meta mt-10">관리자·편집자 전용 화면입니다. 계정은 관리자가 만듭니다.</p>
      </div>
    </main>
  );
}
