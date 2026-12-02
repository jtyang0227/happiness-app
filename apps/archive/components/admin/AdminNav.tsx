'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/admin', label: 'Dashboard', exact: true },
  { href: '/admin/archives', label: 'Archives', exact: true },
  { href: '/admin/archives/new', label: 'Add New' },
  { href: '/admin/import', label: 'URL Import' },
  { href: '/admin/collections', label: 'Collections' },
  { href: '/admin/categories', label: 'Categories' },
  { href: '/admin/tags', label: 'Tags' },
  { href: '/admin/media', label: 'Media Library' },
  { href: '/admin/users', label: 'Users & Roles', admin: true },
  { href: '/admin/settings', label: 'Settings', admin: true },
];

export function AdminNav({ isAdmin, onNavigate }: { isAdmin: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="관리자 메뉴" className="flex flex-col">
      {ITEMS.filter((i) => isAdmin || !i.admin).map((i) => {
        const active = i.exact
          ? path === i.href || (i.href === '/admin/archives' && /^\/admin\/archives\/[0-9a-f-]{36}/.test(path))
          : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-10 items-center border-l-2 px-4 text-[13px] font-medium tracking-[0.04em]',
              active ? 'border-ink bg-paper text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
