import type { Metadata } from 'next';
import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { logoutAction } from '@/lib/actions/session';
import { AdminNav } from '@/components/admin/AdminNav';
import { AdminMobileMenu } from '@/components/admin/AdminMobileMenu';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s — Admin' }, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole('editor');
  return (
    <div className="min-h-dvh bg-ivory">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:text-ivory">
        본문으로 건너뛰기
      </a>
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-ivory px-2 lg:px-6">
        <div className="flex items-center gap-1">
          <AdminMobileMenu isAdmin={user.role === 'admin'} />
          <Link href="/admin" className="px-2 text-sm font-extrabold tracking-[0.18em]">HAPPINESS</Link>
          <span className="meta hidden sm:inline">ARCHIVE CMS</span>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/" target="_blank" className="hidden text-xs font-medium tracking-[0.06em] underline underline-offset-4 sm:inline">사이트 보기 ↗</Link>
          <span className="meta hidden md:inline">{user.displayName} · {user.role.toUpperCase()}</span>
          <form action={logoutAction}>
            <button type="submit" className="h-9 border border-line px-3 text-xs font-medium tracking-[0.06em] hover:border-ink">LOG OUT</button>
          </form>
        </div>
      </header>
      <div className="flex">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 overflow-y-auto border-r border-line py-4 lg:block">
          <AdminNav isAdmin={user.role === 'admin'} />
        </aside>
        <main id="admin-main" className="min-w-0 flex-1 px-4 py-8 md:px-8 lg:px-10">{children}</main>
      </div>
    </div>
  );
}
