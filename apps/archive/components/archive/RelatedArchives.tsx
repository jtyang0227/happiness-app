import type { ArchiveCard as Card } from '@/lib/types';
import { ArchiveCard } from './ArchiveCard';

export function RelatedArchives({ items, title = 'Related' }: { items: Card[]; title?: string }) {
  if (!items.length) return null;
  return (
    <section className="border-t border-line px-4 py-14 md:px-10 md:py-18" aria-labelledby="related-h">
      <h2 id="related-h" className="mb-8 text-[28px] font-extrabold tracking-[-0.03em] md:text-[40px]">{title}</h2>
      <div className="grid grid-cols-2 items-start gap-x-4 md:grid-cols-3 md:gap-x-6 lg:grid-cols-6">
        {items.map((c) => (
          <ArchiveCard key={c.id} card={c} sizes="(min-width: 1024px) 16vw, (min-width: 768px) 33vw, 50vw" />
        ))}
      </div>
    </section>
  );
}
