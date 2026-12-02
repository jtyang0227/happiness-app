'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { AdminArchiveRow } from '@/lib/queries/admin';
import { bulkSetStatus, setArchiveDeleted } from '@/lib/actions/archives';
import { archiveNo, formatDate } from '@/lib/utils';
import { Notice, PermissionBadge, StatusBadge } from './ui';
import { ConfirmButton } from './ConfirmButton';
import { Button } from '@/components/ui/button';

export function ArchiveTable({ items, trash }: { items: AdminArchiveRow[]; trash: boolean }) {
  const router = useRouter();
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [msg, setMsg] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const [seenItems, setSeenItems] = React.useState(items);
  if (seenItems !== items) {
    setSeenItems(items);
    setSel(new Set());
  }
  const all = items.length > 0 && sel.size === items.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (status: 'draft' | 'published' | 'archived') =>
    start(async () => {
      const r = await bulkSetStatus([...sel], status);
      setMsg(r.message ?? null);
      router.refresh();
    });

  if (!items.length) return <p className="prose-kr border-t border-ink py-12">{trash ? '휴지통이 비어 있습니다.' : '자료가 없습니다.'}</p>;
  return (
    <div>
      {msg ? <div className="mb-4"><Notice tone="ok">{msg}</Notice></div> : null}
      {!trash ? (
        <div className="mb-3 flex flex-wrap items-center gap-2" aria-live="polite">
          <span className="meta mr-2">{sel.size}개 선택</span>
          <Button size="sm" variant="quiet" disabled={!sel.size || pending} onClick={() => bulk('published')}>공개</Button>
          <Button size="sm" variant="quiet" disabled={!sel.size || pending} onClick={() => bulk('draft')}>초안으로</Button>
          <Button size="sm" variant="quiet" disabled={!sel.size || pending} onClick={() => bulk('archived')}>보관</Button>
        </div>
      ) : (
        <p className="meta mb-3">휴지통의 자료는 공개 사이트에 보이지 않습니다. 복원하면 원래 상태로 돌아갑니다.</p>
      )}
      <div className="overflow-x-auto border-t border-ink">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="border-b border-line font-mono text-[11px] tracking-[0.06em] text-muted uppercase">
              {!trash ? (
                <th className="w-10 py-2"><input type="checkbox" aria-label="모두 선택" checked={all} onChange={() => setSel(all ? new Set() : new Set(items.map((i) => i.id)))} /></th>
              ) : null}
              <th className="w-14 py-2" />
              <th className="py-2">No. / Title</th>
              <th className="py-2">Format</th>
              <th className="py-2">Rights</th>
              <th className="py-2">Status</th>
              <th className="py-2">Updated</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className="border-b border-line align-middle">
                {!trash ? (
                  <td className="py-2"><input type="checkbox" aria-label={`${a.title} 선택`} checked={sel.has(a.id)} onChange={() => toggle(a.id)} /></td>
                ) : null}
                <td className="py-2">
                  {a.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.thumb} alt="" width={40} height={40} className="h-10 w-10 object-cover" loading="lazy" />
                  ) : <span className="block h-10 w-10 bg-paper" aria-hidden />}
                </td>
                <td className="py-2 pr-4">
                  <span className="meta mr-2">{archiveNo(a.no)}</span>
                  {trash ? <span className="font-kr text-[15px]">{a.title}</span> : (
                    <Link href={`/admin/archives/${a.id}/edit`} className="font-kr text-[15px] hover:underline">{a.title}</Link>
                  )}
                  {a.isFeatured ? <span className="meta ml-2">★</span> : null}
                </td>
                <td className="py-2 font-mono text-xs">{a.format}</td>
                <td className="py-2"><PermissionBadge value={a.permission} /></td>
                <td className="py-2"><StatusBadge status={a.status} /></td>
                <td className="py-2 font-mono text-xs text-muted">{formatDate(trash && a.deletedAt ? a.deletedAt : a.updatedAt)}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  {trash ? (
                    <Button size="sm" variant="quiet" onClick={() => start(async () => { await setArchiveDeleted(a.id, false); router.refresh(); })}>복원</Button>
                  ) : (
                    <>
                      {a.status === 'published' ? <Link href={`/archive/${a.slug}`} target="_blank" className="mr-3 text-xs underline underline-offset-4">보기 ↗</Link> : null}
                      <ConfirmButton confirmLabel="휴지통으로" onConfirm={async () => { await setArchiveDeleted(a.id, true); router.refresh(); }}>삭제</ConfirmButton>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
