'use server';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { db } from '../db';
import { audit, requireRole } from '../auth';
import { revalidatePublic, UUID, type ActionState } from './common';

const Input = z.object({
  id: z.string().regex(UUID).optional(),
  title: z.string().trim().min(1, '제목을 입력하세요.').max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, '영문 소문자·숫자·하이픈만 쓸 수 있습니다.').max(80),
  description: z.string().trim().max(1000),
  curatorName: z.string().trim().max(80),
  status: z.enum(['draft', 'published', 'archived']),
  sortOrder: z.number().int().min(0).max(9999),
  items: z.array(z.string().regex(UUID)).max(300),
});

export async function saveCollection(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireRole('editor');
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('payload') ?? '{}'));
  } catch {
    return { ok: false, message: '요청을 읽지 못했습니다.' };
  }
  const p = Input.safeParse(raw);
  if (!p.success) {
    const errors: Record<string, string> = {};
    for (const i of p.error.issues) errors[i.path.join('.')] ??= i.message;
    return { ok: false, message: '입력값을 확인하세요.', errors };
  }
  const v = p.data;
  const s = db();
  const [taken] = await s`select id from collections where slug = ${v.slug} ${v.id ? s`and id <> ${v.id}` : s``}`;
  if (taken) return { ok: false, message: '이미 쓰는 slug입니다.', errors: { slug: '이미 쓰는 slug입니다.' } };
  let id = v.id;
  await s.begin(async (tx) => {
    if (id) {
      await tx`update collections set title = ${v.title}, slug = ${v.slug}, description = ${v.description || null}, curator_name = ${v.curatorName || null},
        status = ${v.status}, sort_order = ${v.sortOrder}, is_sample = false,
        published_at = case when ${v.status} = 'published' then coalesce(published_at, now()) else published_at end, updated_at = now()
        where id = ${id}`;
    } else {
      const [r] = await tx`insert into collections (title, slug, description, curator_id, curator_name, status, sort_order, published_at)
        values (${v.title}, ${v.slug}, ${v.description || null}, ${user.id}, ${v.curatorName || null}, ${v.status}, ${v.sortOrder}, ${v.status === 'published' ? new Date() : null})
        returning id`;
      id = r.id;
    }
    await tx`delete from collection_items where collection_id = ${id!}`;
    for (const [i, aid] of [...new Set(v.items)].entries()) {
      await tx`insert into collection_items (collection_id, archive_id, sort_order) select ${id!}, a.id, ${i} from archives a where a.id = ${aid}`;
    }
  });
  await audit(user.id, v.id ? 'collection.update' : 'collection.create', 'collection', id, { title: v.title, status: v.status, items: v.items.length });
  revalidatePublic();
  if (!v.id) redirect(`/admin/collections/${id}/edit?saved=1`);
  return { ok: true, message: '저장했습니다.', id };
}

export async function deleteCollection(id: string) {
  const user = await requireRole('editor');
  if (!UUID.test(id)) return;
  await db()`update collections set deleted_at = now(), updated_at = now() where id = ${id}`;
  await audit(user.id, 'collection.delete', 'collection', id);
  revalidatePublic();
  redirect('/admin/collections');
}
