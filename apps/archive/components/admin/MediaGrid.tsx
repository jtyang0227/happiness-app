'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteOrphanMedia } from '@/lib/actions/archives';
import { archiveNo } from '@/lib/utils';
import { Notice } from './ui';
import { ConfirmButton } from './ConfirmButton';

type M = { id: string; url: string; width: number | null; height: number | null; alt: string; archive: { id: string; no: number; title: string } | null };

export function MediaGrid({ items, canDelete }: { items: M[]; canDelete: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = React.useState<{ ok: boolean; message?: string } | null>(null);
  if (!items.length) return <p className="prose-kr border-t border-ink py-10">이미지가 없습니다.</p>;
  return (
    <>
      {msg ? <div className="mb-4"><Notice tone={msg.ok ? 'ok' : 'error'}>{msg.message}</Notice></div> : null}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {items.map((m) => (
          <li key={m.id} className="border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.url} alt={m.alt} loading="lazy" className="aspect-square w-full bg-paper object-cover" />
            <div className="flex flex-col gap-1 p-2">
              <p className="meta">{m.width}×{m.height}</p>
              {m.archive ? (
                <Link href={`/admin/archives/${m.archive.id}/edit`} className="truncate font-kr text-xs underline underline-offset-2">{archiveNo(m.archive.no)} {m.archive.title}</Link>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="meta">연결 없음</span>
                  {canDelete ? <ConfirmButton confirmLabel="파일 삭제" onConfirm={async () => { setMsg(await deleteOrphanMedia(m.id)); router.refresh(); }}>삭제</ConfirmButton> : null}
                </div>
              )}
              {!m.alt ? <p className="font-kr text-[11px] text-danger">대체 텍스트 없음</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
