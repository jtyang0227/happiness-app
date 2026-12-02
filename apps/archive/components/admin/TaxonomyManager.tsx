'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { createTaxon, deleteTaxon, mergeTags, renameTaxon } from '@/lib/actions/taxonomy';
import { Button } from '@/components/ui/button';
import { keepForm } from '@/components/admin/keepForm';
import { Input, Select } from '@/components/ui/input';
import { Notice } from './ui';
import { ConfirmButton } from './ConfirmButton';

type Row = { id: string; name: string; slug: string; count: number };

export function TaxonomyManager({ kind, rows, canDelete }: { kind: 'subjects' | 'tags'; rows: Row[]; canDelete: boolean }) {
  const router = useRouter();
  const [state, action, pending] = React.useActionState(createTaxon.bind(null, kind), null);
  const [msg, setMsg] = React.useState<{ ok: boolean; message?: string } | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [into, setInto] = React.useState('');
  const [filter, setFilter] = React.useState('');
  const formRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { if (state?.ok) formRef.current?.reset(); }, [state]);
  const run = async (p: Promise<{ ok: boolean; message?: string }>) => { const r = await p; setMsg(r); router.refresh(); };
  const shown = filter ? rows.filter((r) => r.name.toLowerCase().includes(filter.toLowerCase())) : rows;
  const unused = rows.filter((r) => r.count === 0).length;

  return (
    <div className="flex flex-col gap-8">
      <form ref={formRef} onSubmit={keepForm(action)} className="flex max-w-xl gap-2">
        <label htmlFor={`new-${kind}`} className="sr-only">새 이름</label>
        <Input id={`new-${kind}`} name="name" maxLength={60} placeholder={kind === 'tags' ? '새 태그' : '새 주제'} required />
        <Button type="submit" disabled={pending}>ADD</Button>
      </form>
      {state ? <Notice tone={state.ok ? 'ok' : 'error'}>{state.message}</Notice> : null}
      {msg ? <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.message}</Notice> : null}

      {kind === 'tags' && rows.length > 1 ? (
        <section aria-labelledby="h-merge" className="flex flex-wrap items-end gap-2 border border-line p-4">
          <h2 id="h-merge" className="eyebrow w-full">Merge</h2>
          <label className="sr-only" htmlFor="m-from">합칠 태그</label>
          <Select id="m-from" value={from} onChange={(e) => setFrom(e.target.value)} className="w-48"><option value="">이 태그를…</option>{rows.map((r) => <option key={r.id} value={r.id}>#{r.name} ({r.count})</option>)}</Select>
          <label className="sr-only" htmlFor="m-into">남길 태그</label>
          <Select id="m-into" value={into} onChange={(e) => setInto(e.target.value)} className="w-48"><option value="">…이 태그로</option>{rows.filter((r) => r.id !== from).map((r) => <option key={r.id} value={r.id}>#{r.name} ({r.count})</option>)}</Select>
          <ConfirmButton disabled={!from || !into} confirmLabel="합치기(되돌릴 수 없음)" onConfirm={() => run(mergeTags(from, into)).then(() => { setFrom(''); setInto(''); })}>합치기</ConfirmButton>
        </section>
      ) : null}

      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="meta">{rows.length}개{unused ? ` · 쓰지 않는 것 ${unused}개` : ''}</p>
          <label className="sr-only" htmlFor={`f-${kind}`}>찾기</label>
          <input id={`f-${kind}`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="찾기" className="h-9 w-40 border border-line bg-transparent px-2 font-kr text-sm outline-none focus:border-ink" />
        </div>
        <ul className="border-t border-ink">
          {shown.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line py-2">
              {editing === r.id ? (
                <form className="flex flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); await run(renameTaxon(kind, r.id, name)); setEditing(null); }}>
                  <label className="sr-only" htmlFor={`rn-${r.id}`}>새 이름</label>
                  <Input id={`rn-${r.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus className="h-9" />
                  <Button size="sm" type="submit">저장</Button>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(null)}>취소</Button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate font-kr text-[15px]">{kind === 'tags' ? '#' : ''}{r.name}</span>
                  <span className="meta">{r.slug}</span>
                  <span className="meta w-16 text-right">{r.count}건</span>
                  <Button size="sm" variant="quiet" onClick={() => { setEditing(r.id); setName(r.name); }}>이름 변경</Button>
                  {canDelete ? (
                    <ConfirmButton confirmLabel={r.count ? `${r.count}건에서 빠짐 · 삭제` : '삭제'} onConfirm={() => run(deleteTaxon(kind, r.id))}>삭제</ConfirmButton>
                  ) : null}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
