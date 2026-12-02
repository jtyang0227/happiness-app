'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV } from './nav';
import { cn } from '@/lib/utils';

export function NavLinks({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <>
      {NAV.map((n) => {
        const active = n.href === '/' ? path === '/' : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn('hover:text-muted', active && 'underline underline-offset-[6px]', className)}
          >
            {n.label}
          </Link>
        );
      })}
    </>
  );
}
