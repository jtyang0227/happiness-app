import Link from 'next/link';
import type { Taxon } from '@/lib/types';

export function FormatNavigation({ formats }: { formats: Taxon[] }) {
  return (
    <div className="grid grid-cols-2 border-t border-ink sm:grid-cols-3 lg:grid-cols-6">
      {formats.map((f) => (
        <Link
          key={f.slug}
          href={`/archive?format=${f.slug}`}
          className="flex flex-col gap-2 border-r border-b border-line py-6 pr-3 pl-4 hover:bg-paper lg:border-b-0"
        >
          <span className="text-2xl font-semibold tracking-[-0.01em] md:text-[28px]">{f.name}</span>
          <span className="font-mono text-xs text-muted">{f.count ?? 0} items</span>
        </Link>
      ))}
    </div>
  );
}
