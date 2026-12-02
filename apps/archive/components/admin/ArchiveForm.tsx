'use client';
import * as React from 'react';
import Link from 'next/link';
import { saveArchive } from '@/lib/actions/archives';
import type { EditableArchive, EditableMedia } from '@/lib/queries/admin';
import type { ArchiveStatus, FormatSlug, PermissionStatus } from '@/lib/types';
import { slugify, archiveNo } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field, Notice, PERMISSION_TEXT } from './ui';
import { FORMAT_FIELDS } from './formatFields';
import { MediaUploader } from './MediaUploader';
import { cn } from '@/lib/utils';

type Opt = { id: string; name: string; slug: string };

function splitList(s: string) {
  return s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
}

export function ArchiveForm({ initial, formats, subjects, flash }: { initial: EditableArchive | null; formats: (Opt & { slug: FormatSlug })[]; subjects: Opt[]; flash?: string }) {
  const [state, action, pending] = React.useActionState(saveArchive, null);
  const [title, setTitle] = React.useState(initial?.title ?? '');
  const [slug, setSlug] = React.useState(initial?.slug ?? '');
  const [slugTouched, setSlugTouched] = React.useState(Boolean(initial));
  const [description, setDescription] = React.useState(initial?.description ?? '');
  const [format, setFormat] = React.useState<FormatSlug>(initial?.format ?? 'image');
  const [content, setContent] = React.useState<Record<string, string>>(initial?.content ?? {});
  const [status, setStatus] = React.useState<ArchiveStatus>(initial?.status ?? 'draft');
  const [featured, setFeatured] = React.useState(initial?.isFeatured ?? false);
  const [subjectIds, setSubjectIds] = React.useState<string[]>(initial?.subjectIds ?? []);
  const [tags, setTags] = React.useState((initial?.tags ?? []).join(', '));
  const [creators, setCreators] = React.useState((initial?.creators ?? []).join(', '));
  const [sourceUrl, setSourceUrl] = React.useState(initial?.sourceUrl ?? '');
  const [media, setMedia] = React.useState<EditableMedia[]>(initial?.media ?? []);
  const [source, setSource] = React.useState(initial?.source ?? { sourceTitle: '', creatorCredit: '', licenseType: '', permissionStatus: 'unknown' as PermissionStatus, attributionText: '' });
  const errors = state && !state.ok ? state.errors ?? {} : {};

  const payload = JSON.stringify({
    id: initial?.id,
    title,
    slug,
    description,
    format,
    content: Object.fromEntries(FORMAT_FIELDS[format].map((f) => [f.key, content[f.key] ?? ''])),
    status,
    isFeatured: featured,
    subjectIds,
    tags: splitList(tags),
    creators: splitList(creators),
    sourceUrl,
    media: media.map((m) => ({ id: m.id, alt: m.alt, isPrimary: m.isPrimary })),
    source,
  });
  // 저장 안 된 변경 감지: 마지막으로 저장된 내용과 지금 내용을 비교한다.
  const [baseline, setBaseline] = React.useState(payload);
  const [seenState, setSeenState] = React.useState(state);
  if (seenState !== state) {
    setSeenState(state);
    if (state?.ok) setBaseline(payload);
  }
  const dirty = payload !== baseline;
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const publishBlockers = [
    !media.length && '이미지 1장 이상',
    media.some((m) => !m.alt.trim()) && '모든 이미지의 대체 텍스트',
    source.permissionStatus === 'denied' && '“사용 불가”가 아닌 권리 상태',
  ].filter(Boolean) as string[];

  return (
    <form action={action} className="grid grid-cols-1 gap-10 xl:grid-cols-12" noValidate>
      <input type="hidden" name="payload" value={payload} />
      <div className="flex flex-col gap-10 xl:col-span-8">
        {flash ? <Notice tone="ok">{flash}</Notice> : null}
        {state ? <Notice tone={state.ok ? 'ok' : 'error'}>{state.message}</Notice> : null}

        <section aria-labelledby="sec-basic" className="flex flex-col gap-5">
          <h2 id="sec-basic" className="eyebrow border-b border-line pb-2">Basic</h2>
          <Field label="Title *" htmlFor="title" error={errors.title}>
            <Input id="title" value={title} maxLength={200} aria-invalid={Boolean(errors.title)} onChange={(e) => { setTitle(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} />
          </Field>
          <Field label="Slug *" htmlFor="slug" error={errors.slug} hint={<>주소: /archive/<b>{slug || '…'}</b> · 영문 소문자·숫자·하이픈. 한글 제목이면 직접 적어 주세요.</>}>
            <Input id="slug" value={slug} maxLength={120} aria-invalid={Boolean(errors.slug)} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-')); }} />
          </Field>
          <Field label="Description" htmlFor="description" error={errors.description}>
            <Textarea id="description" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </section>

        <section aria-labelledby="sec-format" className="flex flex-col gap-5">
          <h2 id="sec-format" className="eyebrow border-b border-line pb-2">Format &amp; Details</h2>
          <fieldset>
            <legend className="sr-only">형식</legend>
            <div className="flex flex-wrap gap-2">
              {formats.map((f) => (
                <label key={f.slug} className={cn('flex h-9 cursor-pointer items-center border px-3.5 text-xs font-medium tracking-[0.08em] uppercase', format === f.slug ? 'border-ink bg-ink text-ivory' : 'border-line hover:border-ink')}>
                  <input type="radio" name="format-radio" value={f.slug} checked={format === f.slug} onChange={() => setFormat(f.slug)} className="sr-only" />
                  {f.name}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-5 md:grid-cols-2">
            {FORMAT_FIELDS[format].map((f) => (
              <Field key={f.key} label={f.label} htmlFor={`c-${f.key}`} className={f.long ? 'md:col-span-2' : undefined}>
                {f.long ? (
                  <Textarea id={`c-${f.key}`} className="min-h-56" value={content[f.key] ?? ''} maxLength={20000} onChange={(e) => setContent({ ...content, [f.key]: e.target.value })} />
                ) : (
                  <Input id={`c-${f.key}`} value={content[f.key] ?? ''} placeholder={f.placeholder} maxLength={500} onChange={(e) => setContent({ ...content, [f.key]: e.target.value })} />
                )}
              </Field>
            ))}
          </div>
        </section>

        <section aria-labelledby="sec-media" className="flex flex-col gap-3">
          <h2 id="sec-media" className="eyebrow border-b border-line pb-2">Images</h2>
          <MediaUploader value={media} onChange={setMedia} error={errors.media} />
        </section>

        <section aria-labelledby="sec-tax" className="flex flex-col gap-5">
          <h2 id="sec-tax" className="eyebrow border-b border-line pb-2">Classification</h2>
          <fieldset>
            <legend className="mb-1.5 block font-mono text-xs tracking-[0.06em] text-muted uppercase">Subjects</legend>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => {
                const on = subjectIds.includes(s.id);
                return (
                  <label key={s.id} className={cn('flex h-9 cursor-pointer items-center border px-3 text-xs font-medium', on ? 'border-ink bg-ink text-ivory' : 'border-line hover:border-ink')}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setSubjectIds(on ? subjectIds.filter((x) => x !== s.id) : [...subjectIds, s.id])} />
                    {s.name}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <Field label="Tags" htmlFor="tags" hint="쉼표로 구분 · 최대 20개 · 없는 태그는 새로 만들어집니다">
            <Input id="tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="concrete, minimal, light" />
          </Field>
          <Field label="Creators" htmlFor="creators" hint="쉼표로 구분 · 첫 번째가 카드에 표시됩니다">
            <Input id="creators" value={creators} onChange={(e) => setCreators(e.target.value)} />
          </Field>
        </section>

        <section aria-labelledby="sec-src" className="flex flex-col gap-5">
          <h2 id="sec-src" className="eyebrow border-b border-line pb-2">Source &amp; Rights</h2>
          {initial?.importedAt ? <p className="meta">URL Import로 만든 자료입니다 · {initial.importedAt.slice(0, 10)}</p> : null}
          <Field label="Source URL" htmlFor="sourceUrl" error={errors.sourceUrl} hint="같은 출처(추적 파라미터 제외)는 한 번만 등록할 수 있습니다">
            <Input id="sourceUrl" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://" />
          </Field>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Source title" htmlFor="sourceTitle"><Input id="sourceTitle" value={source.sourceTitle} onChange={(e) => setSource({ ...source, sourceTitle: e.target.value })} /></Field>
            <Field label="Credit" htmlFor="creatorCredit"><Input id="creatorCredit" value={source.creatorCredit} onChange={(e) => setSource({ ...source, creatorCredit: e.target.value })} placeholder="© Photographer / Studio" /></Field>
            <Field label="License" htmlFor="licenseType"><Input id="licenseType" value={source.licenseType} onChange={(e) => setSource({ ...source, licenseType: e.target.value })} placeholder="All rights reserved, CC BY 4.0 …" /></Field>
            <Field label="Permission *" htmlFor="permissionStatus" error={errors['source.permissionStatus']}>
              <Select id="permissionStatus" value={source.permissionStatus} onChange={(e) => setSource({ ...source, permissionStatus: e.target.value as PermissionStatus })}>
                {(Object.keys(PERMISSION_TEXT) as PermissionStatus[]).map((p) => <option key={p} value={p}>{PERMISSION_TEXT[p]}</option>)}
              </Select>
            </Field>
          </div>
          {source.permissionStatus === 'unknown' ? <Notice>권리 상태가 “확인 전”입니다. 공개는 가능하지만 대시보드에 확인 필요로 남습니다. 출처 표기와 사용 허락 여부를 확인해 주세요.</Notice> : null}
          <Field label="Attribution text" htmlFor="attributionText" hint="상세 화면 출처 영역에 그대로 보입니다">
            <Textarea id="attributionText" className="min-h-20" value={source.attributionText} onChange={(e) => setSource({ ...source, attributionText: e.target.value })} />
          </Field>
        </section>
      </div>

      <aside className="xl:col-span-4">
        <div className="sticky top-20 flex flex-col gap-5 border border-ink p-5">
          {initial ? <p className="meta">{archiveNo(initial.no)}</p> : <p className="meta">NEW ARCHIVE</p>}
          <Field label="Status" htmlFor="status">
            <Select id="status" value={status} onChange={(e) => setStatus(e.target.value as ArchiveStatus)}>
              <option value="draft">Draft — 비공개</option>
              <option value="published">Published — 공개</option>
              <option value="archived">Archived — 보관(비공개)</option>
            </Select>
          </Field>
          {status === 'published' && publishBlockers.length ? (
            <Notice tone="error">공개하려면 필요: {publishBlockers.join(', ')}</Notice>
          ) : null}
          <label className="flex items-center gap-2 font-kr text-sm">
            <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} /> 홈 Featured에 노출
          </label>
          <Button type="submit" disabled={pending} className="w-full">{pending ? '저장 중…' : initial ? 'SAVE' : 'CREATE'}</Button>
          {dirty ? <p className="meta" role="status">저장하지 않은 변경이 있습니다</p> : null}
          {initial && initial.status === 'published' ? (
            <Link href={`/archive/${initial.slug}`} target="_blank" className="text-xs underline underline-offset-4">공개 화면 보기 ↗</Link>
          ) : null}
        </div>
      </aside>
    </form>
  );
}
