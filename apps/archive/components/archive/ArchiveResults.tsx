'use client';
import * as React from 'react';
import type { ArchiveCard as Card, ViewMode } from '@/lib/types';
import { MasonryGrid, EditorialGrid, ArchiveList } from './Grids';
import { Button } from '@/components/ui/button';

/** 첫 페이지는 서버가 그리고, 다음 페이지는 스크롤(IntersectionObserver) 또는 "더 보기" 버튼으로 불러온다. */
export function ArchiveResults({
  initial,
  total,
  query,
  view,
  pageSize = 30,
}: {
  initial: Card[];
  total: number;
  query: string;
  view: ViewMode;
  pageSize?: number;
}) {
  const [items, setItems] = React.useState(initial);
  const [state, setState] = React.useState<'idle' | 'loading' | 'error'>('idle');
  const sentinel = React.useRef<HTMLDivElement>(null);
  const hasMore = items.length < total;

  const loadMore = React.useCallback(async () => {
    if (state === 'loading' || !hasMore) return;
    setState('loading');
    try {
      const res = await fetch(`/api/archives?${query}${query ? '&' : ''}offset=${items.length}&limit=${pageSize}`);
      if (!res.ok) throw new Error(String(res.status));
      const data: { items: Card[] } = await res.json();
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...data.items.filter((d) => !seen.has(d.id))];
      });
      setState('idle');
    } catch {
      setState('error');
    }
  }, [state, hasMore, query, items.length, pageSize]);

  React.useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || state !== 'idle') return;
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, state, loadMore]);

  return (
    <>
      {view === 'editorial' ? <EditorialGrid items={items} /> : view === 'list' ? <ArchiveList items={items} /> : <MasonryGrid items={items} />}
      <div ref={sentinel} className="mt-10 flex flex-col items-center gap-3" aria-live="polite">
        <p className="meta">
          {items.length} / {total}
        </p>
        {hasMore ? (
          <>
            {state === 'error' ? <p className="font-kr text-sm text-danger">불러오지 못했습니다. 다시 시도해 주세요.</p> : null}
            <Button variant="outline" onClick={loadMore} disabled={state === 'loading'}>
              {state === 'loading' ? 'LOADING…' : state === 'error' ? '다시 시도' : 'MORE ↓'}
            </Button>
          </>
        ) : null}
      </div>
    </>
  );
}
