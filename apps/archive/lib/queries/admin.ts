import { db } from '../db';
import { publicUrl } from '../storage';
import { escapeLike } from './archives';
import type { ArchiveStatus, FormatSlug, PermissionStatus, Role } from '../types';

// 관리자 화면 전용 조회. 호출하는 화면이 먼저 requireRole을 통과해야 한다.

export async function dashboardStats() {
  const [r] = await db()`select
    (select count(*)::int from archives where deleted_at is null) as total,
    (select count(*)::int from archives where deleted_at is null and status = 'published') as published,
    (select count(*)::int from archives where deleted_at is null and status = 'draft') as drafts,
    (select count(*)::int from archives where deleted_at is not null) as trashed,
    (select count(*)::int from collections where deleted_at is null) as collections,
    (select count(*)::int from import_jobs where status = 'fetched') as imports_waiting,
    (select count(*)::int from archives a join source_records s on s.archive_id = a.id
      where a.deleted_at is null and s.permission_status = 'unknown') as rights_unknown`;
  return r as Record<'total' | 'published' | 'drafts' | 'trashed' | 'collections' | 'imports_waiting' | 'rights_unknown', number>;
}

export interface AdminArchiveRow {
  id: string;
  no: number;
  title: string;
  slug: string;
  status: ArchiveStatus;
  format: string;
  isFeatured: boolean;
  permission: PermissionStatus | null;
  thumb: string | null;
  updatedAt: string;
  deletedAt: string | null;
}

export async function adminListArchives(p: { tab: 'all' | ArchiveStatus | 'trash'; q?: string; offset?: number; limit?: number }) {
  const s = db();
  const limit = Math.min(p.limit ?? 50, 100);
  const offset = Math.max(p.offset ?? 0, 0);
  const q = (p.q ?? '').trim().toLowerCase().slice(0, 100);
  const where = s`
    ${p.tab === 'trash' ? s`a.deleted_at is not null` : s`a.deleted_at is null`}
    ${p.tab !== 'all' && p.tab !== 'trash' ? s`and a.status = ${p.tab}` : s``}
    ${q ? s`and (a.search_text like ${'%' + escapeLike(q) + '%'} or a.archive_no::text = ${q.replace(/^no\.?\s*0*/, '')})` : s``}`;
  const [rows, [{ total }]] = await Promise.all([
    s`select a.id, a.archive_no, a.title, a.slug, a.status, a.is_featured, a.updated_at, a.deleted_at, f.name as format,
        sr.permission_status, m.storage_path
      from archives a join formats f on f.id = a.format_id
      left join source_records sr on sr.archive_id = a.id
      left join media_assets m on m.archive_id = a.id and m.is_primary
      where ${where} order by a.updated_at desc limit ${limit} offset ${offset}`,
    s`select count(*)::int as total from archives a where ${where}`,
  ]);
  const items: AdminArchiveRow[] = rows.map((r) => ({
    id: r.id,
    no: Number(r.archive_no),
    title: r.title,
    slug: r.slug,
    status: r.status,
    format: r.format,
    isFeatured: r.is_featured,
    permission: r.permission_status,
    thumb: r.storage_path ? publicUrl(r.storage_path) : null,
    updatedAt: new Date(r.updated_at).toISOString(),
    deletedAt: r.deleted_at ? new Date(r.deleted_at).toISOString() : null,
  }));
  return { items, total: total as number, offset, limit };
}

export interface EditableMedia { id: string; url: string; width: number | null; height: number | null; blur: string | null; alt: string; isPrimary: boolean }

export interface EditableArchive {
  id: string;
  no: number;
  title: string;
  slug: string;
  description: string;
  format: FormatSlug;
  content: Record<string, string>;
  status: ArchiveStatus;
  isFeatured: boolean;
  subjectIds: string[];
  tags: string[];
  creators: string[];
  sourceUrl: string;
  media: EditableMedia[];
  source: { sourceTitle: string; creatorCredit: string; licenseType: string; permissionStatus: PermissionStatus; attributionText: string };
  deletedAt: string | null;
  importedAt: string | null;
}

export async function getArchiveForEdit(id: string): Promise<EditableArchive | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const s = db();
  const [a] = await s`select a.*, f.slug as format_slug from archives a join formats f on f.id = a.format_id where a.id = ${id}`;
  if (!a) return null;
  const [subjects, tags, creators, media, [src]] = await Promise.all([
    s`select subject_id from archive_subjects where archive_id = ${id}`,
    s`select t.name from archive_tags x join tags t on t.id = x.tag_id where x.archive_id = ${id} order by t.name`,
    s`select c.name from archive_creators x join creators c on c.id = x.creator_id where x.archive_id = ${id} order by x.sort_order`,
    s`select id, storage_path, width, height, blur_data, alt_text, is_primary from media_assets where archive_id = ${id} order by is_primary desc, sort_order, created_at`,
    s`select * from source_records where archive_id = ${id}`,
  ]);
  return {
    id: a.id,
    no: Number(a.archive_no),
    title: a.title,
    slug: a.slug,
    description: a.description ?? '',
    format: a.format_slug,
    content: a.content ?? {},
    status: a.status,
    isFeatured: a.is_featured,
    subjectIds: subjects.map((x) => x.subject_id),
    tags: tags.map((x) => x.name),
    creators: creators.map((x) => x.name),
    sourceUrl: a.source_url ?? '',
    media: media.map((m) => ({ id: m.id, url: publicUrl(m.storage_path), width: m.width, height: m.height, blur: m.blur_data, alt: m.alt_text ?? '', isPrimary: m.is_primary })),
    source: {
      sourceTitle: src?.source_title ?? '',
      creatorCredit: src?.creator_credit ?? '',
      licenseType: src?.license_type ?? '',
      permissionStatus: src?.permission_status ?? 'unknown',
      attributionText: src?.attribution_text ?? '',
    },
    deletedAt: a.deleted_at ? new Date(a.deleted_at).toISOString() : null,
    importedAt: src?.imported_at ? new Date(src.imported_at).toISOString() : null,
  };
}

export async function allFormats() {
  return (await db()`select id, name, slug from formats order by sort_order`).map((r) => ({ id: r.id as string, name: r.name as string, slug: r.slug as FormatSlug }));
}

export async function allSubjects() {
  return (await db()`select su.id, su.name, su.slug, (select count(*)::int from archive_subjects x where x.subject_id = su.id) as count from subjects su order by su.name`)
    .map((r) => ({ id: r.id as string, name: r.name as string, slug: r.slug as string, count: r.count as number }));
}

export async function allTags() {
  return (await db()`select t.id, t.name, t.slug, (select count(*)::int from archive_tags x where x.tag_id = t.id) as count from tags t order by t.name`)
    .map((r) => ({ id: r.id as string, name: r.name as string, slug: r.slug as string, count: r.count as number }));
}

export async function recentImports(limit = 20) {
  const rows = await db()`select j.id, j.url, j.status, j.error_message, j.created_at, j.archive_id, j.extracted_metadata->>'title' as title, a.archive_no
    from import_jobs j left join archives a on a.id = j.archive_id order by j.created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id as string,
    url: r.url as string,
    status: r.status as string,
    error: r.error_message as string | null,
    title: r.title as string | null,
    archiveId: r.archive_id as string | null,
    archiveNo: r.archive_no ? Number(r.archive_no) : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function adminCollections() {
  const rows = await db()`select co.id, co.title, co.slug, co.status, co.sort_order, co.updated_at,
      (select count(*)::int from collection_items ci where ci.collection_id = co.id) as count
    from collections co where co.deleted_at is null order by co.sort_order, co.updated_at desc`;
  return rows.map((r) => ({ id: r.id as string, title: r.title as string, slug: r.slug as string, status: r.status as ArchiveStatus, sortOrder: r.sort_order as number, count: r.count as number, updatedAt: new Date(r.updated_at).toISOString() }));
}

export async function getCollectionForEdit(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const s = db();
  const [co] = await s`select * from collections where id = ${id} and deleted_at is null`;
  if (!co) return null;
  const items = await s`select a.id, a.archive_no, a.title, a.status, m.storage_path from collection_items ci
    join archives a on a.id = ci.archive_id left join media_assets m on m.archive_id = a.id and m.is_primary
    where ci.collection_id = ${id} order by ci.sort_order`;
  return {
    id: co.id as string,
    title: co.title as string,
    slug: co.slug as string,
    description: (co.description ?? '') as string,
    curatorName: (co.curator_name ?? '') as string,
    status: co.status as ArchiveStatus,
    sortOrder: co.sort_order as number,
    items: items.map((r) => ({ id: r.id as string, no: Number(r.archive_no), title: r.title as string, status: r.status as ArchiveStatus, thumb: r.storage_path ? publicUrl(r.storage_path) : null })),
  };
}

/** 컬렉션에 넣을 자료 고르기용 — 삭제되지 않은 자료 전체(제목·번호). */
export async function archivePickList() {
  const rows = await db()`select a.id, a.archive_no, a.title, a.status, m.storage_path from archives a
    left join media_assets m on m.archive_id = a.id and m.is_primary where a.deleted_at is null order by a.archive_no desc limit 1000`;
  return rows.map((r) => ({ id: r.id as string, no: Number(r.archive_no), title: r.title as string, status: r.status as ArchiveStatus, thumb: r.storage_path ? publicUrl(r.storage_path) : null }));
}

export async function mediaLibrary(p: { filter: 'all' | 'unattached'; offset?: number }) {
  const s = db();
  const rows = await s`select m.id, m.storage_path, m.width, m.height, m.alt_text, m.created_at, a.id as archive_id, a.archive_no, a.title
    from media_assets m left join archives a on a.id = m.archive_id
    ${p.filter === 'unattached' ? s`where m.archive_id is null` : s``}
    order by m.created_at desc limit 96 offset ${p.offset ?? 0}`;
  return rows.map((r) => ({
    id: r.id as string,
    url: publicUrl(r.storage_path),
    width: r.width as number | null,
    height: r.height as number | null,
    alt: (r.alt_text ?? '') as string,
    archive: r.archive_id ? { id: r.archive_id as string, no: Number(r.archive_no), title: r.title as string } : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function listUsers() {
  const rows = await db()`select id, email, display_name, role, disabled, created_at,
      (select max(created_at) from audit_logs l where l.user_id = p.id and l.action = 'login') as last_login
    from profiles p order by created_at`;
  return rows.map((r) => ({
    id: r.id as string,
    email: r.email as string,
    displayName: r.display_name as string,
    role: r.role as Role,
    disabled: r.disabled as boolean,
    lastLogin: r.last_login ? new Date(r.last_login).toISOString() : null,
  }));
}

export async function recentAudit(limit = 15) {
  const rows = await db()`select l.action, l.target_type, l.target_id, l.created_at, p.display_name from audit_logs l
    left join profiles p on p.id = l.user_id order by l.created_at desc limit ${limit}`;
  return rows.map((r) => ({ action: r.action as string, target: r.target_type as string, targetId: r.target_id as string | null, at: new Date(r.created_at).toISOString(), who: (r.display_name ?? '—') as string }));
}

export async function settingsValues() {
  const rows = await db()`select key, value from settings`;
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string>;
}
