'use server';
import { revalidatePath, updateTag } from 'next/cache';
import { db } from '../db';
import { audit, requireRole } from '../auth';
import { safeHref } from '../safe-url';
import type { ActionState } from './common';

export async function saveSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const email = String(form.get('contact_email') ?? '').trim().slice(0, 200);
  const instagram = String(form.get('instagram_url') ?? '').trim().slice(0, 300);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: '연락처 이메일 형식을 확인하세요.' };
  if (instagram && !safeHref(instagram)) return { ok: false, message: 'Instagram 주소는 https 링크여야 합니다.' };
  const s = db();
  for (const [k, v] of [['contact_email', email], ['instagram_url', instagram]] as const) {
    await s`insert into settings (key, value) values (${k}, ${s.json(v)}) on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
  await audit(me.id, 'settings.update', 'settings', null, { contact_email: email, instagram_url: instagram });
  updateTag('site-settings');
  revalidatePath('/', 'layout');
  return { ok: true, message: '저장했습니다.' };
}
