'use client';

import type { ReactNode } from 'react';
import { cx } from './cx';
import { useIdle } from './hooks';

/**
 * 방 하나의 틀. 작품은 화면을 다 쓰고, 글자와 단추(header·controls)는 손대지 않으면 물러난다.
 * 키보드로 단추에 와 있으면 물러나지 않는다(has-focus-visible).
 * overlay면 단추가 작품 위에 얹혀 작품이 화면 끝까지 닿는다.
 */
export function RoomFrame({ children, header, controls, idleMs = 8000, overlay = false }: {
  children: ReactNode; header: ReactNode; controls: ReactNode; idleMs?: number; overlay?: boolean;
}) {
  const idle = useIdle(idleMs);
  const chrome = cx(
    'transition-opacity duration-700 ease-room motion-reduce:transition-none has-focus-visible:opacity-100',
    idle ? 'opacity-0' : 'opacity-100',
  );
  return (
    <main className={cx('relative flex min-h-dvh flex-col bg-ink text-paper', idle && 'cursor-none')}>
      <header className={cx('flex items-center justify-between gap-4 px-2 pt-[env(safe-area-inset-top)] md:px-5', overlay && 'absolute inset-x-0 top-0 z-10', chrome)}>{header}</header>
      <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
      <footer className={cx('flex flex-wrap items-center gap-x-1 px-2 pb-[env(safe-area-inset-bottom)] md:px-5', overlay && 'absolute inset-x-0 bottom-0 z-10', chrome)}>{controls}</footer>
    </main>
  );
}

export interface PlacardText { title: string; year: string; medium: string; body: readonly string[] }

/** 벽에 붙는 작품 설명판 */
export function Placard({ text, className }: { text: PlacardText; className?: string }) {
  return (
    <div className={cx('max-w-md break-keep', className)}>
      <h1 className="font-serif text-2xl leading-snug md:text-3xl">{text.title}</h1>
      <p className="mt-2 text-sm text-paper/70">{text.year}</p>
      <p className="text-sm text-paper/70">{text.medium}</p>
      {text.body.map((p) => (
        <p key={p} className="mt-4 text-[0.9375rem] leading-7 text-paper/90">{p}</p>
      ))}
    </div>
  );
}
