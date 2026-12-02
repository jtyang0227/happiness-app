'use client';
import * as React from 'react';
import Image from 'next/image';
import type { Media } from '@/lib/types';
import { cn } from '@/lib/utils';

/** 원본 비율로 자리를 먼저 잡고(레이아웃 흔들림 없음), 로드되면 블러 → 선명. */
export function ArchiveImage({
  media,
  sizes,
  priority = false,
  className,
  fill = false,
}: {
  media: Media | null;
  sizes: string;
  priority?: boolean;
  className?: string;
  fill?: boolean;
}) {
  const [loaded, setLoaded] = React.useState(false);
  if (!media) {
    return <div className={cn('aspect-[4/5] w-full bg-[#E8E4DC]', className)} role="img" aria-label="이미지 없음" />;
  }
  const w = media.width || 1200;
  const h = media.height || 1500;
  return (
    <div
      className={cn('relative w-full overflow-hidden bg-[#E8E4DC]', className)}
      style={fill ? undefined : { aspectRatio: `${w} / ${h}` }}
    >
      <Image
        src={media.url}
        alt={media.alt}
        fill
        sizes={sizes}
        priority={priority}
        placeholder={media.blur ? 'blur' : 'empty'}
        blurDataURL={media.blur ?? undefined}
        onLoad={() => setLoaded(true)}
        data-loaded={loaded}
        className="img-reveal object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}
