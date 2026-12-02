import Link from 'next/link';
import type { ArchiveCard as Card } from '@/lib/types';
import { archiveNo, cn } from '@/lib/utils';
import { ArchiveImage } from './ArchiveImage';

export type CardVariant = 'masonry' | 'editorial' | 'compact';

export const MASONRY_SIZES = '(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw';

export function ArchiveMeta({ card, extra }: { card: Card; extra?: string }) {
  return (
    <p className="meta uppercase">
      {archiveNo(card.no)} · {card.format.name}
      {extra ? ` · ${extra}` : ''}
    </p>
  );
}

export function ArchiveCard({
  card,
  variant = 'masonry',
  priority = false,
  sizes,
  className,
}: {
  card: Card;
  variant?: CardVariant;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const href = `/archive/${card.slug}`;
  if (variant === 'compact') {
    return (
      <Link href={href} className={cn('group grid grid-cols-[64px_1fr] items-center gap-4', className)}>
        <ArchiveImage media={card.media} sizes="64px" className="aspect-square" fill />
        <span className="flex flex-col gap-1">
          <ArchiveMeta card={card} />
          <span className="text-[15px] font-semibold leading-snug group-hover:underline">{card.title}</span>
        </span>
      </Link>
    );
  }
  if (variant === 'editorial') {
    return (
      <article className={cn('group flex flex-col gap-4', className)}>
        <Link href={href} tabIndex={-1} aria-hidden>
          <ArchiveImage media={card.media} sizes={sizes ?? '(min-width: 1024px) 50vw, 100vw'} priority={priority} />
        </Link>
        <ArchiveMeta card={card} extra={card.creator ?? undefined} />
        <h3 className="text-2xl font-semibold tracking-[-0.02em] md:text-[32px]">
          <Link href={href} className="hover:underline">{card.title}</Link>
        </h3>
        {card.description ? <p className="prose-kr max-w-xl text-[15px]">{card.description}</p> : null}
      </article>
    );
  }
  return (
    <article className={cn('group mb-6 flex flex-col gap-2 md:mb-7', className)}>
      <Link href={href} className="relative block" aria-label={card.title}>
        <ArchiveImage media={card.media} sizes={sizes ?? MASONRY_SIZES} priority={priority} />
        {card.description ? (
          <span className="absolute inset-0 hidden flex-col justify-end gap-1.5 bg-ink/70 p-4 text-ivory opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 md:flex">
            <span className="font-kr text-[13px] leading-relaxed line-clamp-4">{card.description}</span>
          </span>
        ) : null}
      </Link>
      <ArchiveMeta card={card} />
      <h3 className="text-[14px] leading-snug font-semibold md:text-[15px]">
        <Link href={href} className="hover:underline">{card.title}</Link>
      </h3>
    </article>
  );
}
