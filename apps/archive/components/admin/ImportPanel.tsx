'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { approveImport, previewImport, rejectImport, type PreviewState } from '@/lib/actions/import';
import type { FormatSlug, PermissionStatus } from '@/lib/types';
import { archiveNo, hostOfUrl } from '@/lib/import-display';
import { Button } from '@/components/ui/button';
import { keepForm } from './keepForm';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field, Notice, PERMISSION_TEXT } from './ui';

export function ImportPanel({ formats }: { formats: { slug: FormatSlug; name: string }[] }) {
  const router = useRouter();
  const [preview, previewAction, fetching] = React.useActionState(previewImport, null);
  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={keepForm(previewAction)} className="flex flex-col gap-3">
        <Field label="URL" htmlFor="import-url" hint="공개 웹 페이지의 제목·설명·대표 이미지를 읽어 초안을 만듭니다. 내부망·로컬 주소는 차단됩니다.">
          <div className="flex gap-2">
            <Input id="import-url" name="url" type="url" required placeholder="https://" className="flex-1" />
            <Button type="submit" disabled={fetching}>{fetching ? '읽는 중…' : 'FETCH'}</Button>
          </div>
        </Field>
        {preview && !preview.ok ? (
          <Notice tone="error">
            {preview.message}
            {preview.duplicate ? (
              <> — <Link className="underline" href={`/admin/archives/${preview.duplicate.id}/edit`}>{archiveNo(preview.duplicate.no)} {preview.duplicate.title}</Link></>
            ) : null}
          </Notice>
        ) : null}
      </form>

      {preview?.ok ? <ImportReview key={preview.jobId} preview={preview} formats={formats} onRejected={() => router.refresh()} /> : null}
    </div>
  );
}

type OkPreview = Extract<PreviewState, { ok: true }>;

function ImportReview({ preview, formats, onRejected }: { preview: OkPreview; formats: { slug: FormatSlug; name: string }[]; onRejected: () => void }) {
  const [approve, approveAction, saving] = React.useActionState(approveImport, null);
  const m = preview.meta;
  const [draft, setDraft] = React.useState({
    title: m.title ?? '',
    description: m.description ?? '',
    format: (m.type === 'article' ? 'text' : 'website') as FormatSlug,
    includeImage: Boolean(m.image),
    sourceTitle: m.siteName ?? hostOfUrl(preview.finalUrl),
    creatorCredit: m.author ?? m.siteName ?? '',
    permissionStatus: 'unknown' as PermissionStatus,
  });
  const [gone, setGone] = React.useState(false);
  if (gone) return <Notice>버렸습니다. 다른 URL을 입력하세요.</Notice>;
  return (
        <form action={approveAction} className="grid grid-cols-1 gap-8 border border-ink p-5 lg:grid-cols-12">
          <input type="hidden" name="payload" value={JSON.stringify({ jobId: preview.jobId, ...draft })} />
          <div className="lg:col-span-5">
            <p className="eyebrow mb-3">Preview</p>
            {preview.meta.image ? (
              // 미리보기는 원 사이트 이미지를 직접 보여 준다(referrer 없이). 승인하면 서버가 검사 후 복사해 저장한다.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.meta.image} alt="" referrerPolicy="no-referrer" className="aspect-[4/3] w-full bg-paper object-cover" />
            ) : <div className="grid aspect-[4/3] place-items-center bg-paper font-kr text-sm text-muted">대표 이미지 없음</div>}
            <p className="meta mt-3 break-all">{preview.finalUrl}</p>
            {preview.finalUrl !== preview.url ? <p className="meta mt-1">리다이렉트됨 · 원래 주소 {preview.url}</p> : null}
            {preview.meta.image ? (
              <label className="mt-4 flex items-center gap-2 font-kr text-sm">
                <input type="checkbox" checked={draft.includeImage} onChange={(e) => setDraft({ ...draft, includeImage: e.target.checked })} /> 대표 이미지를 복사해 저장
              </label>
            ) : null}
          </div>
          <div className="flex flex-col gap-5 lg:col-span-7">
            {approve && !approve.ok ? <Notice tone="error">{approve.message}</Notice> : null}
            <Field label="Title *" htmlFor="imp-title"><Input id="imp-title" value={draft.title} maxLength={200} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
            <Field label="Description" htmlFor="imp-desc"><Textarea id="imp-desc" value={draft.description} maxLength={2000} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Format" htmlFor="imp-format">
                <Select id="imp-format" value={draft.format} onChange={(e) => setDraft({ ...draft, format: e.target.value as FormatSlug })}>
                  {formats.map((f) => <option key={f.slug} value={f.slug}>{f.name}</option>)}
                </Select>
              </Field>
              <Field label="Permission" htmlFor="imp-perm">
                <Select id="imp-perm" value={draft.permissionStatus} onChange={(e) => setDraft({ ...draft, permissionStatus: e.target.value as PermissionStatus })}>
                  {(Object.keys(PERMISSION_TEXT) as PermissionStatus[]).map((p) => <option key={p} value={p}>{PERMISSION_TEXT[p]}</option>)}
                </Select>
              </Field>
              <Field label="Source title" htmlFor="imp-st"><Input id="imp-st" value={draft.sourceTitle} onChange={(e) => setDraft({ ...draft, sourceTitle: e.target.value })} /></Field>
              <Field label="Credit" htmlFor="imp-cr"><Input id="imp-cr" value={draft.creatorCredit} onChange={(e) => setDraft({ ...draft, creatorCredit: e.target.value })} /></Field>
            </div>
            <Notice>승인하면 <b>비공개 초안</b>이 만들어집니다. 편집 화면에서 대체 텍스트·권리를 확인한 뒤 공개하세요.</Notice>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving || !draft.title.trim()}>{saving ? '만드는 중…' : 'APPROVE → DRAFT'}</Button>
              <Button type="button" variant="quiet" disabled={saving} onClick={async () => { await rejectImport(preview.jobId); setGone(true); onRejected(); }}>버리기</Button>
            </div>
          </div>
        </form>
  );
}
