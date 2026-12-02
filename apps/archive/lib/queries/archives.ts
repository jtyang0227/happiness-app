import { db } from '../db';
import { publicUrl } from '../storage';
import type { ArchiveCard, ArchiveDetail, FormatSlug, Media, SortMode, Taxon } from '../types';

// 공개 조회는 반드시 published + 삭제 안 된 자료만. 이 파일의 모든 쿼리는 PUBLIC 조건을 거친다.

type Row = Record<string, unknown>;

export function mediaFromRow(r: Row, prefix = ''): Media | null {
  const p = r[`${prefix}storage_path`] as string | null;
  if (!p) return null;
  return {
    id: String(r[`${prefix}media_id`] ?? ''),
    url: publicUrl(p),
    width: (r[`${prefix}width`] as number | null) ?? null,
    height: (r[`${prefix}height`] as number | null) ?? null,
    blur: (r[`${prefix}blur_data`] as string | null) ?? null,
    alt: ((r[`${prefix}alt_text`] as string | null) || (r.title as string) || '').trim(),
  };
}

function toIso(v: unknown) {
  return v instanceof Date ? v.toISOString() : v ? String(v) : null;
}

export function cardFromRow(r: Row): ArchiveCard {
  return {
    id: r.id as string,
    no: Number(r.archive_no),
    title: r.title as string,
    slug: r.slug as string,
    description: (r.description as string | null) ?? null,
    format: { name: r.format_name as string, slug: r.format_slug as FormatSlug },
    creator: (r.creator as string | null) ?? null,
    publishedAt: toIso(r.published_at),
    media: mediaFromRow(r),
  };
}

const sql = () => db();

function cardSelect() {
  const s = sql();
  return s`
    select a.id, a.archive_no, a.title, a.slug, a.description, a.published_at,
      f.name as format_name, f.slug as format_slug,
      (select c.name from archive_creators ac join creators c on c.id = ac.creator_id
        where ac.archive_id = a.id order by ac.sort_order limit 1) as creator,
      m.id as media_id, m.storage_path, m.width, m.height, m.blur_data, m.alt_text
    from archives a
    join formats f on f.id = a.format_id
    left join media_assets m on m.archive_id = a.id and m.is_primary
  `;
}

const PUBLIC = () => sql()`a.status = 'published' and a.deleted_at is null`;

export function escapeLike(q: string) {
  return q.replace(/[\\%_]/g, (c) => '\\' + c);
}

export interface ArchiveQuery {
  format?: string;
  subject?: string;
  tags?: string[];
  q?: string;
  from?: number;
  sort?: SortMode;
  offset?: number;
  limit?: number;
}

export async function listArchives(p: ArchiveQuery) {
  const s = sql();
  const limit = Math.min(Math.max(p.limit ?? 30, 1), 60);
  const offset = Math.max(p.offset ?? 0, 0);
  const q = (p.q ?? '').trim().toLowerCase().slice(0, 100);
  const tags = (p.tags ?? []).filter(Boolean).slice(0, 5);

  const where = s`
    ${PUBLIC()}
    ${p.format ? s`and f.slug = ${p.format}` : s``}
    ${p.subject ? s`and exists (select 1 from archive_subjects x join subjects su on su.id = x.subject_id where x.archive_id = a.id and su.slug = ${p.subject})` : s``}
    ${tags.length ? s`and (select count(distinct t.slug) from archive_tags x join tags t on t.id = x.tag_id where x.archive_id = a.id and t.slug in ${s(tags)}) = ${tags.length}` : s``}
    ${p.from ? s`and a.published_at >= make_date(${p.from}, 1, 1)` : s``}
    ${q ? s`and (a.search_text like ${'%' + escapeLike(q) + '%'} or to_tsvector('simple', a.search_text) @@ plainto_tsquery('simple', ${q}) or similarity(a.search_text, ${q}) > 0.25)` : s``}
  `;

  const order =
    p.sort === 'oldest' ? s`a.published_at asc nulls last, a.archive_no asc`
    : p.sort === 'title' ? s`lower(a.title) asc`
    : p.sort === 'number' ? s`a.archive_no desc`
    : q ? s`(a.title ilike ${'%' + escapeLike(q) + '%'}) desc, a.published_at desc nulls last`
    : s`a.published_at desc nulls last, a.archive_no desc`;

  const [rows, [{ total }]] = await Promise.all([
    s`${cardSelect()} where ${where} order by ${order} limit ${limit} offset ${offset}`,
    s`select count(*)::int as total from archives a join formats f on f.id = a.format_id where ${where}`,
  ]);
  return { items: rows.map(cardFromRow), total: total as number, offset, limit };
}

export async function featuredArchives(limit = 4) {
  const s = sql();
  const rows = await s`${cardSelect()} where ${PUBLIC()} and a.is_featured order by a.published_at desc nulls last limit ${limit}`;
  return rows.map(cardFromRow);
}

export async function recentArchives(limit = 8) {
  const s = sql();
  const rows = await s`${cardSelect()} where ${PUBLIC()} order by a.published_at desc nulls last, a.archive_no desc limit ${limit}`;
  return rows.map(cardFromRow);
}

export async function randomArchives(limit = 1, excludeIds: string[] = []) {
  const s = sql();
  const ex = excludeIds.filter((x) => /^[0-9a-f-]{36}$/.test(x));
  const rows = await s`${cardSelect()} where ${PUBLIC()} ${ex.length ? s`and a.id not in ${s(ex)}` : s``}
    order by random() limit ${Math.min(limit, 24)}`;
  return rows.map(cardFromRow);
}

export async function publicCount() {
  const [{ n }] = await sql()`select count(*)::int as n from archives a where ${PUBLIC()}`;
  return n as number;
}

export async function formatsWithCount(): Promise<(Taxon & { slug: FormatSlug })[]> {
  const rows = await sql()`
    select f.id, f.name, f.slug,
      (select count(*)::int from archives a where a.format_id = f.id and ${PUBLIC()}) as count
    from formats f order by f.sort_order`;
  return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, count: r.count }));
}

export async function subjectsWithCount(): Promise<Taxon[]> {
  const rows = await sql()`
    select su.id, su.name, su.slug, count(a.id)::int as count
    from subjects su
    left join archive_subjects x on x.subject_id = su.id
    left join archives a on a.id = x.archive_id and ${PUBLIC()}
    group by su.id order by su.name`;
  return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, count: r.count }));
}

export async function popularTags(limit = 24): Promise<Taxon[]> {
  const rows = await sql()`
    select t.id, t.name, t.slug, count(a.id)::int as count
    from tags t
    join archive_tags x on x.tag_id = t.id
    join archives a on a.id = x.archive_id and ${PUBLIC()}
    group by t.id order by count(a.id) desc, t.name limit ${limit}`;
  return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, count: r.count }));
}

export async function getArchiveBySlug(slug: string): Promise<ArchiveDetail | null> {
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  const s = sql();
  const [row] = await s`${cardSelect()} where ${PUBLIC()} and a.slug = ${slug}`;
  if (!row) return null;
  const [[extra], gallery, tags, subjects, creators, [source], collections] = await Promise.all([
    s`select content, source_url, status from archives where id = ${row.id}`,
    s`select id as media_id, storage_path, width, height, blur_data, alt_text from media_assets
      where archive_id = ${row.id} order by is_primary desc, sort_order, created_at`,
    s`select t.id, t.name, t.slug from archive_tags x join tags t on t.id = x.tag_id where x.archive_id = ${row.id} order by t.name`,
    s`select su.id, su.name, su.slug from archive_subjects x join subjects su on su.id = x.subject_id where x.archive_id = ${row.id} order by su.name`,
    s`select c.name, c.slug, c.website from archive_creators x join creators c on c.id = x.creator_id where x.archive_id = ${row.id} order by x.sort_order`,
    s`select original_url, source_title, creator_credit, license_type, permission_status, attribution_text from source_records where archive_id = ${row.id}`,
    s`select co.title, co.slug from collection_items ci join collections co on co.id = ci.collection_id
      where ci.archive_id = ${row.id} and co.status = 'published' and co.deleted_at is null order by co.sort_order`,
  ]);
  return {
    ...cardFromRow(row),
    content: (extra.content ?? {}) as Record<string, string>,
    sourceUrl: extra.source_url ?? null,
    status: extra.status,
    gallery: gallery.map((g) => mediaFromRow({ ...g, title: row.title })!).filter(Boolean),
    tags: tags.map((t) => ({ id: t.id, name: t.name, slug: t.slug })),
    subjects: subjects.map((t) => ({ id: t.id, name: t.name, slug: t.slug })),
    creators: creators.map((c) => ({ name: c.name, slug: c.slug, website: c.website })),
    source: source
      ? {
          originalUrl: source.original_url,
          sourceTitle: source.source_title,
          creatorCredit: source.creator_credit,
          licenseType: source.license_type,
          permissionStatus: source.permission_status,
          attributionText: source.attribution_text,
        }
      : null,
    collections: collections.map((c) => ({ title: c.title, slug: c.slug })),
  };
}

/** 관련 자료 점수: 같은 태그 2, 같은 주제 1.5, 같은 컬렉션 2, 같은 형식 1. 동점은 최신순. */
export async function relatedArchives(id: string, limit = 6) {
  const s = sql();
  const rows = await s`
    with me as (select id, format_id from archives where id = ${id}),
    scored as (
      select a.id,
        2 * (select count(*) from archive_tags x where x.archive_id = a.id and x.tag_id in (select tag_id from archive_tags where archive_id = ${id}))
        + 1.5 * (select count(*) from archive_subjects x where x.archive_id = a.id and x.subject_id in (select subject_id from archive_subjects where archive_id = ${id}))
        + 2 * (select count(*) from collection_items x where x.archive_id = a.id and x.collection_id in (select collection_id from collection_items where archive_id = ${id}))
        + case when a.format_id = (select format_id from me) then 1 else 0 end as score
      from archives a where ${PUBLIC()} and a.id <> ${id}
    )
    ${cardSelect()} join scored sc on sc.id = a.id
    where sc.score > 0
    order by sc.score desc, a.published_at desc nulls last
    limit ${limit}`;
  return rows.map(cardFromRow);
}
