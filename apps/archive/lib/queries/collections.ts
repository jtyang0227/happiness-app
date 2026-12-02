import { db } from '../db';
import { publicUrl } from '../storage';
import type { CollectionCard, Media } from '../types';
import { cardFromRow } from './archives';

const PUBLIC_C = () => db()`co.status = 'published' and co.deleted_at is null`;

async function coversFor(ids: string[]): Promise<Map<string, Media[]>> {
  const map = new Map<string, Media[]>();
  if (!ids.length) return map;
  const s = db();
  const rows = await s`
    select * from (
      select ci.collection_id, m.id as media_id, m.storage_path, m.width, m.height, m.blur_data, coalesce(m.alt_text, a.title) as alt_text,
        row_number() over (partition by ci.collection_id order by ci.sort_order) as rn
      from collection_items ci
      join archives a on a.id = ci.archive_id and a.status = 'published' and a.deleted_at is null
      join media_assets m on m.archive_id = a.id and m.is_primary
      where ci.collection_id in ${s(ids)}
    ) t where rn <= 3`;
  for (const r of rows) {
    const list = map.get(r.collection_id) ?? [];
    list.push({ id: r.media_id, url: publicUrl(r.storage_path), width: r.width, height: r.height, blur: r.blur_data, alt: r.alt_text ?? '' });
    map.set(r.collection_id, list);
  }
  return map;
}

export async function listCollections(limit = 60): Promise<CollectionCard[]> {
  const s = db();
  const rows = await s`
    select co.id, co.title, co.slug, co.description, co.published_at,
      coalesce(p.display_name, co.curator_name) as curator,
      (select count(*)::int from collection_items ci join archives a on a.id = ci.archive_id
        where ci.collection_id = co.id and a.status = 'published' and a.deleted_at is null) as count
    from collections co left join profiles p on p.id = co.curator_id
    where ${PUBLIC_C()}
    order by co.sort_order, co.published_at desc nulls last
    limit ${limit}`;
  const covers = await coversFor(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    slug: r.slug,
    description: r.description,
    curator: r.curator,
    count: r.count,
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
    covers: covers.get(r.id) ?? [],
  }));
}

export async function getCollectionBySlug(slug: string) {
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  const s = db();
  const [co] = await s`
    select co.id, co.title, co.slug, co.description, co.published_at, coalesce(p.display_name, co.curator_name) as curator
    from collections co left join profiles p on p.id = co.curator_id
    where ${PUBLIC_C()} and co.slug = ${slug}`;
  if (!co) return null;
  const items = await s`
    select a.id, a.archive_no, a.title, a.slug, a.description, a.published_at,
      f.name as format_name, f.slug as format_slug,
      (select c.name from archive_creators ac join creators c on c.id = ac.creator_id where ac.archive_id = a.id order by ac.sort_order limit 1) as creator,
      m.id as media_id, m.storage_path, m.width, m.height, m.blur_data, m.alt_text
    from collection_items ci
    join archives a on a.id = ci.archive_id and a.status = 'published' and a.deleted_at is null
    join formats f on f.id = a.format_id
    left join media_assets m on m.archive_id = a.id and m.is_primary
    where ci.collection_id = ${co.id}
    order by ci.sort_order`;
  const others = (await listCollections(12)).filter((c) => c.id !== co.id).slice(0, 3);
  return {
    id: co.id as string,
    title: co.title as string,
    slug: co.slug as string,
    description: co.description as string | null,
    curator: co.curator as string | null,
    publishedAt: co.published_at ? new Date(co.published_at).toISOString() : null,
    items: items.map(cardFromRow),
    others,
  };
}

export async function searchCollections(q: string, limit = 6) {
  const s = db();
  const term = '%' + q.toLowerCase().replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const rows = await s`select co.slug from collections co where ${PUBLIC_C()}
    and (lower(co.title) like ${term} or lower(coalesce(co.description, '')) like ${term}) limit ${limit}`;
  const slugs = new Set(rows.map((r) => r.slug));
  return (await listCollections()).filter((c) => slugs.has(c.slug));
}
