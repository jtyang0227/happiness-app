'use client';
import * as React from 'react';
import Link from 'next/link';
import type { ArchiveCard } from '@/lib/types';
import { ArchiveImage } from '@/components/archive/ArchiveImage';
import { ArchiveMeta } from '@/components/archive/ArchiveCard';

export function RandomDiscovery({ initial, no = '05' }: { initial: ArchiveCard | null; no?: string }) {
  const [card, setCard] = React.useState(initial);
  const [seen, setSeen] = React.useState<string[]>(initial ? [initial.id] : []);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);

  const next = async () => {
    setBusy(true);
    setError(false);
    try {
      let res = await fetch(`/api/random?exclude=${seen.slice(-30).join(',')}`);
      let data: { items: ArchiveCard[] } = await res.json();
      if (!data.items.length) {
        res = await fetch('/api/random');
        data = await res.json();
      }
      const c = data.items[0];
      if (c) {
        setCard(c);
        setSeen((s) => [...s, c.id]);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid grid-cols-4 items-center gap-x-6 gap-y-10 px-4 py-14 md:grid-cols-12 md:px-10 md:py-18">
      <div className="col-span-4 flex flex-col gap-5 md:col-span-5">
        <span className="font-mono text-[13px] text-muted">{no} — RANDOM DISCOVERY</span>
        <h2 className="text-[40px] leading-none font-extrabold tracking-[-0.04em] md:text-[56px]">Something you didn’t look for.</h2>
        <button
          type="button"
          onClick={next}
          disabled={busy}
          className="h-13 self-start border border-ink px-7 text-sm font-semibold tracking-[0.08em] hover:bg-ink hover:text-ivory disabled:opacity-50"
        >
          ↻ 다른 자료 보기
        </button>
        {error ? <p className="font-kr text-sm text-danger">불러오지 못했습니다.</p> : null}
      </div>
      <div className="col-span-4 md:col-span-6 md:col-start-7" aria-live="polite">
        {card ? (
          <Link href={`/archive/${card.slug}`} className="group flex flex-col gap-3">
            <ArchiveImage key={card.id} media={card.media} sizes="(min-width: 768px) 50vw, 100vw" className="aspect-[3/2]" fill />
            <ArchiveMeta card={card} />
            <span className="text-[22px] font-semibold group-hover:underline">{card.title}</span>
          </Link>
        ) : (
          <p className="prose-kr">아직 공개된 자료가 없습니다.</p>
        )}
      </div>
    </section>
  );
}
