'use server';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { db } from '../db';
import { audit, requireRole } from '../auth';
import { normalizeUrl } from '../import/normalize';
import { FORMAT_SLUGS } from '../types';
import { revalidatePublic, slugOrHash, UUID, type ActionState } from './common';

const nullableText = (max: number) => z.string().trim().max(max).transform((v) => v || null);

const ArchiveInput = z.object({
  id: z.string().regex(UUID).optional(),
  title: z.string().trim().min(1, '제목을 입력하세요.').max(200),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, '영문 소문자·숫자·하이픈만 쓸 수 있습니다.').max(120),
  description: nullableText(2000),
  format: z.enum(FORMAT_SLUGS),
  content: z.record(z.string(), z.string().max(20000)).default({}),
  status: z.enum(['draft', 'published', 'archived']),
  isFeatured: z.boolean().default(false),
  subjectIds: z.array(z.string().regex(UUID)).max(10).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  creators: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  sourceUrl: nullableText(2000),
  media: z.array(z.object({ id: z.string().regex(UUID), alt: z.string().trim().max(300), isPrimary: z.boolean() })).max(30).default([]),
  source: z.object({
    sourceTitle: nullableText(200),
    creatorCredit: nullableText(200),
    licenseType: nullableText(120),
    permissionStatus: z.enum(['unknown', 'permitted', 'fair_use', 'requested', 'denied']),
    attributionText: nullableText(1000),
  }),
});
export type ArchiveInputT = z.input<typeof ArchiveInput>;

export async function saveArchive(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireRole('editor');
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('payload') ?? '{}'));
  } catch {
    return { ok: false, message: '요청을 읽지 못했습니다.' };
  }
  const parsed = ArchiveInput.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[i.path.join('.')] ??= i.message;
    return { ok: false, message: '입력값을 확인하세요.', errors };
  }
  const v = parsed.data;
  const errors: Record<string, string> = {};
  let normalized: string | null = null;
  if (v.sourceUrl) {
    normalized = normalizeUrl(v.sourceUrl);
    if (!normalized) errors.sourceUrl = 'http(s) 주소만 쓸 수 있습니다.';
  }
  // 공개하려면 이미지 1장 이상 + 모든 이미지에 대체 텍스트 + 권리 상태가 '사용 불가'가 아니어야 한다.
  if (v.status === 'published') {
    if (!v.media.length) errors.media = '공개하려면 이미지가 1장 이상 필요합니다.';
    if (v.media.some((m) => !m.alt)) errors.media = '공개하려면 모든 이미지에 대체 텍스트(alt)가 필요합니다.';
    if (v.source.permissionStatus === 'denied') errors['source.permissionStatus'] = '권리 상태가 “사용 불가”인 자료는 공개할 수 없습니다.';
  }
  if (Object.keys(errors).length) return { ok: false, message: '입력값을 확인하세요.', errors };

  const s = db();
  const [slugTaken] = await s`select id from archives where slug = ${v.slug} ${v.id ? s`and id <> ${v.id}` : s``}`;
  if (slugTaken) return { ok: false, message: '이미 쓰는 slug입니다.', errors: { slug: '이미 쓰는 slug입니다.' } };
  if (normalized) {
    const [dup] = await s`select archive_no, title from archives where source_url_normalized = ${normalized} ${v.id ? s`and id <> ${v.id}` : s``}`;
    if (dup) return { ok: false, message: '같은 출처 URL의 자료가 이미 있습니다.', errors: { sourceUrl: `이미 등록됨: No. ${dup.archive_no} ${dup.title}` } };
  }

  let id = v.id;
  let before: unknown = null;
  await s.begin(async (tx) => {
    const [fmt] = await tx`select id from formats where slug = ${v.format}`;
    const content = Object.fromEntries(Object.entries(v.content).map(([k, x]) => [k.slice(0, 40), x.trim()]).filter(([, x]) => x));
    if (id) {
      const [old] = await tx`select title, slug, status, is_featured, deleted_at from archives where id = ${id} for update`;
      if (!old) throw new Error('NOT_FOUND');
      before = old;
      await tx`update archives set title = ${v.title}, slug = ${v.slug}, description = ${v.description}, content = ${tx.json(content)},
        format_id = ${fmt.id}, source_url = ${v.sourceUrl}, source_url_normalized = ${normalized}, status = ${v.status},
        is_featured = ${v.isFeatured}, is_sample = false,
        published_at = case when ${v.status} = 'published' then coalesce(published_at, now()) else published_at end,
        updated_at = now()
        where id = ${id}`;
    } else {
      const [row] = await tx`insert into archives (title, slug, description, content, format_id, source_url, source_url_normalized, status, is_featured, published_at, created_by)
        values (${v.title}, ${v.slug}, ${v.description}, ${tx.json(content)}, ${fmt.id}, ${v.sourceUrl}, ${normalized}, ${v.status}, ${v.isFeatured},
          ${v.status === 'published' ? new Date() : null}, ${user.id}) returning id`;
      id = row.id;
    }

    await tx`delete from archive_subjects where archive_id = ${id!}`;
    for (const sid of new Set(v.subjectIds)) await tx`insert into archive_subjects values (${id!}, ${sid}) on conflict do nothing`;

    await tx`delete from archive_tags where archive_id = ${id!}`;
    for (const name of new Set(v.tags.map((t) => t.replace(/^#/, '')))) {
      const slug = slugOrHash(name, 't');
      const [t] = await tx`insert into tags (name, slug) values (${name}, ${slug}) on conflict (slug) do update set slug = excluded.slug returning id`;
      await tx`insert into archive_tags values (${id!}, ${t.id}) on conflict do nothing`;
    }

    await tx`delete from archive_creators where archive_id = ${id!}`;
    for (const [i, name] of [...new Set(v.creators)].entries()) {
      const slug = slugOrHash(name, 'c');
      const [c] = await tx`insert into creators (name, slug) values (${name}, ${slug}) on conflict (slug) do update set slug = excluded.slug returning id`;
      await tx`insert into archive_creators values (${id!}, ${c.id}, ${i}) on conflict do nothing`;
    }

    // 미디어: 목록에 있는 것만 이 자료에 붙인다(다른 자료의 미디어는 가져오지 않음). 빠진 것은 라이브러리로 돌려보낸다.
    const keep = v.media.map((m) => m.id);
    await tx`update media_assets set archive_id = null, is_primary = false where archive_id = ${id!} ${keep.length ? tx`and id not in ${tx(keep)}` : tx``}`;
    await tx`update media_assets set is_primary = false where archive_id = ${id!}`;
    const primaryIdx = Math.max(v.media.findIndex((m) => m.isPrimary), 0);
    for (const [i, m] of v.media.entries()) {
      await tx`update media_assets set archive_id = ${id!}, alt_text = ${m.alt || null}, sort_order = ${i}, is_primary = ${i === primaryIdx}
        where id = ${m.id} and (archive_id is null or archive_id = ${id!})`;
    }

    const src = v.source;
    const [hasSrc] = await tx`select id from source_records where archive_id = ${id!}`;
    if (hasSrc) {
      await tx`update source_records set original_url = ${v.sourceUrl}, source_title = ${src.sourceTitle}, creator_credit = ${src.creatorCredit},
        license_type = ${src.licenseType}, permission_status = ${src.permissionStatus}, attribution_text = ${src.attributionText} where id = ${hasSrc.id}`;
    } else {
      await tx`insert into source_records (archive_id, original_url, source_title, creator_credit, license_type, permission_status, attribution_text)
        values (${id!}, ${v.sourceUrl}, ${src.sourceTitle}, ${src.creatorCredit}, ${src.licenseType}, ${src.permissionStatus}, ${src.attributionText})`;
    }
    await tx`select archive_refresh_search(${id!})`;
  });

  await audit(user.id, v.id ? 'archive.update' : 'archive.create', 'archive', id, { before, after: { title: v.title, slug: v.slug, status: v.status, featured: v.isFeatured } });
  revalidatePublic(v.slug);
  if (!v.id) redirect(`/admin/archives/${id}/edit?saved=1`);
  return { ok: true, message: '저장했습니다.', id };
}

export async function setArchiveDeleted(id: string, deleted: boolean) {
  const user = await requireRole('editor');
  if (!UUID.test(id)) return;
  const [row] = await db()`update archives set deleted_at = ${deleted ? new Date() : null}, updated_at = now() where id = ${id} returning slug`;
  if (!row) return;
  await audit(user.id, deleted ? 'archive.delete' : 'archive.restore', 'archive', id);
  revalidatePublic(row.slug);
}

export async function bulkSetStatus(ids: string[], status: 'draft' | 'published' | 'archived') {
  const user = await requireRole('editor');
  const valid = ids.filter((i) => UUID.test(i)).slice(0, 200);
  if (!valid.length || !['draft', 'published', 'archived'].includes(status)) return { ok: false, message: '선택한 자료가 없습니다.' };
  const s = db();
  if (status === 'published') {
    // 이미지·alt가 없는 자료는 공개하지 않는다(개별 저장과 같은 규칙).
    const blocked = await s`select a.id from archives a where a.id in ${s(valid)} and (
      not exists (select 1 from media_assets m where m.archive_id = a.id)
      or exists (select 1 from media_assets m where m.archive_id = a.id and coalesce(m.alt_text, '') = '')
      or exists (select 1 from source_records sr where sr.archive_id = a.id and sr.permission_status = 'denied'))`;
    const skip = new Set(blocked.map((b) => b.id));
    const ok = valid.filter((v) => !skip.has(v));
    if (ok.length) await s`update archives set status = 'published', published_at = coalesce(published_at, now()), updated_at = now() where id in ${s(ok)}`;
    await audit(user.id, 'archive.bulk_status', 'archive', null, { ids: ok, status, skipped: [...skip] });
    revalidatePublic();
    return { ok: true, message: `${ok.length}건 공개${skip.size ? `, ${skip.size}건은 이미지·alt·권리 확인이 필요해 건너뜀` : ''}` };
  }
  await s`update archives set status = ${status}, updated_at = now() where id in ${s(valid)}`;
  await audit(user.id, 'archive.bulk_status', 'archive', null, { ids: valid, status });
  revalidatePublic();
  return { ok: true, message: `${valid.length}건을 ${status}로 바꿨습니다.` };
}

/** 미디어 라이브러리에서 어떤 자료에도 붙지 않은 이미지만 지운다(파일까지 삭제, 관리자만). */
export async function deleteOrphanMedia(id: string) {
  const user = await requireRole('admin');
  if (!UUID.test(id)) return { ok: false, message: '잘못된 요청' };
  const s = db();
  const [m] = await s`delete from media_assets where id = ${id} and archive_id is null
    and not exists (select 1 from collections c where c.cover_media_id = media_assets.id) returning storage_path`;
  if (!m) return { ok: false, message: '자료에 붙어 있는 이미지는 지울 수 없습니다. 자료에서 먼저 빼세요.' };
  const { removeObject } = await import('../storage');
  await removeObject(m.storage_path).catch(() => undefined);
  await audit(user.id, 'media.delete', 'media', id);
  return { ok: true, message: '이미지를 삭제했습니다.' };
}
