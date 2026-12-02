'use server';
import { revalidatePath } from 'next/cache';
import { db } from '../db';
import { audit, requireRole } from '../auth';
import { revalidatePublic, slugOrHash, UUID, type ActionState } from './common';

type Kind = 'subjects' | 'tags';
const TABLE = { subjects: 'subjects', tags: 'tags' } as const;

export async function createTaxon(kind: Kind, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireRole('editor');
  const name = String(form.get('name') ?? '').trim().replace(/^#/, '').slice(0, 60);
  if (!name) return { ok: false, message: '이름을 입력하세요.' };
  const slug = slugOrHash(name, kind === 'tags' ? 't' : 's');
  const s = db();
  const rows = await s`insert into ${s(TABLE[kind])} (name, slug) values (${name}, ${slug}) on conflict do nothing returning id`;
  if (!rows.length) return { ok: false, message: '같은 이름이나 slug가 이미 있습니다.' };
  await audit(user.id, `${kind}.create`, kind, rows[0].id, { name });
  revalidatePath(`/admin/${kind === 'tags' ? 'tags' : 'categories'}`);
  return { ok: true, message: `“${name}” 추가` };
}

export async function renameTaxon(kind: Kind, id: string, name: string) {
  const user = await requireRole('editor');
  const n = name.trim().replace(/^#/, '').slice(0, 60);
  if (!UUID.test(id) || !n) return { ok: false, message: '이름을 확인하세요.' };
  const s = db();
  try {
    await s`update ${s(TABLE[kind])} set name = ${n} where id = ${id}`;
  } catch {
    return { ok: false, message: '같은 이름이 이미 있습니다.' };
  }
  await audit(user.id, `${kind}.rename`, kind, id, { name: n });
  await refreshAllUsing(kind, id);
  revalidatePublic();
  return { ok: true, message: '바꿨습니다.' };
}

/** 삭제는 관리자만. 연결된 자료에서는 빠진다(자료 자체는 남음). */
export async function deleteTaxon(kind: Kind, id: string) {
  const user = await requireRole('admin');
  if (!UUID.test(id)) return { ok: false, message: '잘못된 요청' };
  const s = db();
  const users = await s`select archive_id from ${s(kind === 'tags' ? 'archive_tags' : 'archive_subjects')} where ${s(kind === 'tags' ? 'tag_id' : 'subject_id')} = ${id}`;
  await s`delete from ${s(TABLE[kind])} where id = ${id}`;
  for (const u of users) await s`select archive_refresh_search(${u.archive_id})`;
  await audit(user.id, `${kind}.delete`, kind, id, { archives: users.length });
  revalidatePublic();
  revalidatePath(`/admin/${kind === 'tags' ? 'tags' : 'categories'}`);
  return { ok: true, message: '삭제했습니다.' };
}

/** 태그 병합: from의 연결을 into로 옮기고 from을 지운다. */
export async function mergeTags(fromId: string, intoId: string) {
  const user = await requireRole('editor');
  if (!UUID.test(fromId) || !UUID.test(intoId) || fromId === intoId) return { ok: false, message: '서로 다른 태그 두 개를 고르세요.' };
  const s = db();
  const moved = await s.begin(async (tx) => {
    const rows = await tx`select archive_id from archive_tags where tag_id = ${fromId}`;
    await tx`insert into archive_tags (archive_id, tag_id) select archive_id, ${intoId} from archive_tags where tag_id = ${fromId} on conflict do nothing`;
    await tx`delete from tags where id = ${fromId}`;
    for (const r of rows) await tx`select archive_refresh_search(${r.archive_id})`;
    return rows.length;
  });
  await audit(user.id, 'tags.merge', 'tags', intoId, { from: fromId, archives: moved });
  revalidatePublic();
  revalidatePath('/admin/tags');
  return { ok: true, message: `${moved}개 자료의 태그를 합쳤습니다.` };
}

async function refreshAllUsing(kind: Kind, id: string) {
  const s = db();
  const rows = await s`select archive_id from ${s(kind === 'tags' ? 'archive_tags' : 'archive_subjects')} where ${s(kind === 'tags' ? 'tag_id' : 'subject_id')} = ${id}`;
  for (const r of rows) await s`select archive_refresh_search(${r.archive_id})`;
}
