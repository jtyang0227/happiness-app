'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { deleteCollection, saveCollection } from '@/lib/actions/collections';
import type { ArchiveStatus } from '@/lib/types';
import { archiveNo, slugify } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field, Notice, StatusBadge } from './ui';
import { ConfirmButton } from './ConfirmButton';

type Item = { id: string; no: number; title: string; status: ArchiveStatus; thumb: string | null };
type Initial = { id: string; title: string; slug: string; description: string; curatorName: string; status: ArchiveStatus; sortOrder: number; items: Item[] };

export function CollectionForm({ initial, pick, flash }: { initial: Initial | null; pick: Item[]; flash?: string }) {
  const [state, action, pending] = React.useActionState(saveCollection, null);
  const [title, setTitle] = React.useState(initial?.title ?? '');
  const [slug, setSlug] = React.useState(initial?.slug ?? '');
  const [touched, setTouched] = React.useState(Boolean(initial));
  const [description, setDescription] = React.useState(initial?.description ?? '');
  const [curatorName, setCuratorName] = React.useState(initial?.curatorName ?? '');
  const [status, setStatus] = React.useState<ArchiveStatus>(initial?.status ?? 'draft');
  const [sortOrder, setSortOrder] = React.useState(initial?.sortOrder ?? 0);
  const [items, setItems] = React.useState<Item[]>(initial?.items ?? []);
  const [q, setQ] = React.useState('');
  const errors = state && !state.ok ? state.errors ?? {} : {};
  const chosen = new Set(items.map((i) => i.id));
  const ql = q.trim().toLowerCase();
  const results = ql ? pick.filter((p) => !chosen.has(p.id) && (p.title.toLowerCase().includes(ql) || String(p.no) === ql.replace(/\D/g, ''))).slice(0, 12) : [];
  const move = (i: number, d: -1 | 1) => { const n = [...items]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setItems(n); };

  return (
    <form action={action} className="grid grid-cols-1 gap-10 xl:grid-cols-12" noValidate>
      <input type="hidden" name="payload" value={JSON.stringify({ id: initial?.id, title, slug, description, curatorName, status, sortOrder, items: items.map((i) => i.id) })} />
      <div className="flex flex-col gap-6 xl:col-span-8">
        {flash ? <Notice tone="ok">{flash}</Notice> : null}
        {state ? <Notice tone={state.ok ? 'ok' : 'error'}>{state.message}</Notice> : null}
        <Field label="Title *" htmlFor="co-title" error={errors.title}>
          <Input id="co-title" value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); if (!touched) setSlug(slugify(e.target.value)); }} />
        </Field>
        <Field label="Slug *" htmlFor="co-slug" error={errors.slug} hint={`/collections/${slug || '…'}`}>
          <Input id="co-slug" value={slug} maxLength={80} onChange={(e) => { setTouched(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-')); }} />
        </Field>
        <Field label="Description" htmlFor="co-desc"><Textarea id="co-desc" value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Curator" htmlFor="co-cur" hint="비우면 만든 사람 이름이 표시됩니다"><Input id="co-cur" value={curatorName} maxLength={80} onChange={(e) => setCuratorName(e.target.value)} /></Field>

        <section aria-labelledby="co-items" className="flex flex-col gap-3">
          <h2 id="co-items" className="eyebrow border-b border-line pb-2">Items ({items.length})</h2>
          <div className="relative">
            <label htmlFor="co-pick" className="sr-only">넣을 자료 검색</label>
            <Input id="co-pick" value={q} onChange={(e) => setQ(e.target.value)} placeholder="자료 제목이나 번호로 찾아 넣기" />
            {results.length ? (
              <ul className="absolute inset-x-0 top-full z-10 max-h-80 overflow-y-auto border border-ink bg-ivory">
                {results.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => { setItems([...items, r]); setQ(''); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-paper">
                      <span className="meta w-14">{archiveNo(r.no)}</span>
                      <span className="min-w-0 flex-1 truncate font-kr text-sm">{r.title}</span>
                      <StatusBadge status={r.status} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {items.length ? (
            <ol className="border-t border-ink">
              {items.map((it, i) => (
                <li key={it.id} className="flex items-center gap-3 border-b border-line py-2">
                  <span className="meta w-6 text-right">{i + 1}</span>
                  {it.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.thumb} alt="" className="h-10 w-10 object-cover" />
                  ) : <span className="h-10 w-10 bg-paper" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate font-kr text-sm">{archiveNo(it.no)} · {it.title}</span>
                  {it.status !== 'published' ? <span className="meta">비공개 — 사이트에 안 보임</span> : null}
                  <button type="button" aria-label="위로" onClick={() => move(i, -1)} disabled={i === 0} className="grid h-8 w-8 place-items-center border border-line disabled:opacity-40"><ArrowUp size={14} aria-hidden /></button>
                  <button type="button" aria-label="아래로" onClick={() => move(i, 1)} disabled={i === items.length - 1} className="grid h-8 w-8 place-items-center border border-line disabled:opacity-40"><ArrowDown size={14} aria-hidden /></button>
                  <button type="button" aria-label="빼기" onClick={() => setItems(items.filter((x) => x.id !== it.id))} className="grid h-8 w-8 place-items-center border border-line hover:border-danger hover:text-danger"><X size={14} aria-hidden /></button>
                </li>
              ))}
            </ol>
          ) : <p className="prose-kr text-sm">아직 넣은 자료가 없습니다.</p>}
        </section>
      </div>
      <aside className="xl:col-span-4">
        <div className="sticky top-20 flex flex-col gap-5 border border-ink p-5">
          <Field label="Status" htmlFor="co-status">
            <Select id="co-status" value={status} onChange={(e) => setStatus(e.target.value as ArchiveStatus)}>
              <option value="draft">Draft — 비공개</option>
              <option value="published">Published — 공개</option>
              <option value="archived">Archived — 보관</option>
            </Select>
          </Field>
          <Field label="Order" htmlFor="co-order" hint="작을수록 목록 앞"><Input id="co-order" type="number" min={0} max={9999} value={sortOrder} onChange={(e) => setSortOrder(Math.max(0, Math.min(9999, Number(e.target.value) || 0)))} /></Field>
          <Button type="submit" disabled={pending}>{pending ? '저장 중…' : initial ? 'SAVE' : 'CREATE'}</Button>
          {initial ? <ConfirmButton confirmLabel="컬렉션 삭제(자료는 남음)" onConfirm={() => deleteCollection(initial.id)}>컬렉션 삭제</ConfirmButton> : null}
        </div>
      </aside>
    </form>
  );
}
