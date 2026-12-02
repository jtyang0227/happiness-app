'use server';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { db } from '../db';
import { audit, requireRole } from '../auth';
import { fetchImage, fetchPageMetadata, ImportError } from '../import';
import { normalizeUrl } from '../import/normalize';
import type { ExtractedMetadata } from '../import/parse';
import { storeImage } from '../images';
import { FORMAT_SLUGS } from '../types';
import { slugify } from '../utils';
import { slugOrHash, UUID } from './common';

export type PreviewState =
  | null
  | { ok: false; message: string; duplicate?: { id: string; no: number; title: string } }
  | { ok: true; jobId: string; url: string; finalUrl: string; meta: ExtractedMetadata };

// 1단계: URL에서 메타데이터만 읽어 미리보기. 아무것도 공개되지 않는다(import_jobs에 기록만).
export async function previewImport(_prev: PreviewState, form: FormData): Promise<PreviewState> {
  const user = await requireRole('editor');
  const url = String(form.get('url') ?? '').trim().slice(0, 2000);
  const normalized = normalizeUrl(url);
  if (!normalized) return { ok: false, message: 'http 또는 https 주소를 입력하세요.' };
  const s = db();
  const [dup] = await s`select id, archive_no, title from archives where source_url_normalized = ${normalized}`;
  if (dup) return { ok: false, message: '이미 등록된 출처입니다.', duplicate: { id: dup.id, no: Number(dup.archive_no), title: dup.title } };
  try {
    const { finalUrl, meta } = await fetchPageMetadata(url);
    const [job] = await s`insert into import_jobs (url, status, extracted_metadata, created_by) values (${url}, 'fetched', ${s.json({ ...meta, finalUrl } as never)}, ${user.id}) returning id`;
    await audit(user.id, 'import.fetch', 'import_job', job.id, { url });
    return { ok: true, jobId: job.id, url, finalUrl, meta };
  } catch (e) {
    const message = e instanceof ImportError ? e.message : '페이지를 읽지 못했습니다.';
    await s`insert into import_jobs (url, status, error_message, created_by) values (${url}, 'failed', ${message}, ${user.id})`;
    return { ok: false, message };
  }
}

const Approve = z.object({
  jobId: z.string().regex(UUID),
  title: z.string().trim().min(1, '제목을 입력하세요.').max(200),
  description: z.string().trim().max(2000),
  format: z.enum(FORMAT_SLUGS),
  includeImage: z.boolean(),
  sourceTitle: z.string().trim().max(200),
  creatorCredit: z.string().trim().max(200),
  permissionStatus: z.enum(['unknown', 'permitted', 'fair_use', 'requested', 'denied']),
});

export type ApproveState = { ok: boolean; message?: string } | null;

// 2단계: 관리자가 확인·수정한 내용으로 "초안"을 만든다. 공개는 편집 화면에서 따로 한다.
export async function approveImport(_prev: ApproveState, form: FormData): Promise<ApproveState> {
  const user = await requireRole('editor');
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('payload') ?? '{}'));
  } catch {
    return { ok: false, message: '요청을 읽지 못했습니다.' };
  }
  const p = Approve.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? '입력값을 확인하세요.' };
  const v = p.data;
  const s = db();
  const [job] = await s`select id, url, status, extracted_metadata from import_jobs where id = ${v.jobId}`;
  if (!job || job.status !== 'fetched') return { ok: false, message: '이미 처리했거나 없는 가져오기입니다.' };
  const meta = (job.extracted_metadata ?? {}) as ExtractedMetadata & { finalUrl?: string };
  const normalized = normalizeUrl(job.url);
  if (!normalized) return { ok: false, message: '주소가 올바르지 않습니다.' };
  const [dup] = await s`select archive_no from archives where source_url_normalized = ${normalized}`;
  if (dup) return { ok: false, message: `이미 등록된 출처입니다(No. ${dup.archive_no}).` };

  // 대표 이미지: 메타데이터에 있던 주소만 받는다(사용자가 바꾼 임의 주소는 받지 않음). 실패해도 자료는 만든다.
  let imageNote = '';
  let stored: Awaited<ReturnType<typeof storeImage>> | null = null;
  if (v.includeImage && meta.image) {
    try {
      stored = await storeImage(await fetchImage(meta.image), 'imports');
    } catch (e) {
      imageNote = ` 대표 이미지는 받지 못했습니다(${e instanceof ImportError ? e.message : '오류'}).`;
    }
  }

  const base = slugify(v.title) || slugOrHash(v.title, 'a');
  let slug = base.slice(0, 100);
  for (let i = 2; (await s`select 1 from archives where slug = ${slug}`).length; i++) slug = `${base.slice(0, 95)}-${i}`;

  const id = await s.begin(async (tx) => {
    const [fmt] = await tx`select id from formats where slug = ${v.format}`;
    const content: Record<string, string> = {};
    if (v.format === 'website') {
      content.url = meta.finalUrl || job.url;
      if (meta.siteName) content.site_name = meta.siteName;
    }
    if (v.format === 'text' && meta.author) content.author = meta.author;
    const [a] = await tx`insert into archives (title, slug, description, content, format_id, source_url, source_url_normalized, status, created_by)
      values (${v.title}, ${slug}, ${v.description || null}, ${tx.json(content)}, ${fmt.id}, ${job.url}, ${normalized}, 'draft', ${user.id}) returning id`;
    if (stored) {
      await tx`insert into media_assets (archive_id, storage_path, media_type, width, height, blur_data, alt_text, is_primary, created_by)
        values (${a.id}, ${stored.storagePath}, 'image/webp', ${stored.width}, ${stored.height}, ${stored.blur}, ${null}, true, ${user.id})`;
    }
    await tx`insert into source_records (archive_id, original_url, source_title, creator_credit, permission_status, imported_at)
      values (${a.id}, ${job.url}, ${v.sourceTitle || null}, ${v.creatorCredit || null}, ${v.permissionStatus}, now())`;
    await tx`update import_jobs set status = 'approved', archive_id = ${a.id}, updated_at = now() where id = ${v.jobId}`;
    await tx`select archive_refresh_search(${a.id})`;
    return a.id as string;
  });
  await audit(user.id, 'import.approve', 'archive', id, { jobId: v.jobId, url: job.url, image: Boolean(stored) });
  redirect(`/admin/archives/${id}/edit?imported=1${imageNote ? '&noimage=1' : ''}`);
}

export async function rejectImport(jobId: string) {
  const user = await requireRole('editor');
  if (!UUID.test(jobId)) return;
  await db()`update import_jobs set status = 'rejected', updated_at = now() where id = ${jobId} and status = 'fetched'`;
  await audit(user.id, 'import.reject', 'import_job', jobId);
}
