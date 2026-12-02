import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { needsSetup } from '@/lib/actions/setup';
import { SetupForm } from './SetupForm';

export const metadata: Metadata = { title: 'First Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  if (!(await needsSetup())) redirect('/admin/login');
  return (
    <main className="grid min-h-dvh place-items-center bg-ivory px-4">
      <div className="w-full max-w-sm">
        <p className="eyebrow mb-3">Archive CMS · Setup</p>
        <h1 className="mb-4 text-4xl font-extrabold tracking-[-0.03em]">첫 관리자</h1>
        <p className="meta mb-10">관리자가 한 명도 없을 때만 열리는 화면입니다. 설정 코드는 배포 빌드 로그에 있습니다.</p>
        <SetupForm />
      </div>
    </main>
  );
}
