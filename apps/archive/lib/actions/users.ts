'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { db } from '../db';
import { audit, hashPassword, requireRole } from '../auth';
import { UUID, type ActionState } from './common';

const NewUser = z.object({
  email: z.string().trim().toLowerCase().email('이메일 형식이 아닙니다.').max(200),
  displayName: z.string().trim().min(1, '이름을 입력하세요.').max(60),
  role: z.enum(['admin', 'editor']),
  password: z.string().min(12, '비밀번호는 12자 이상').max(200),
});

export async function createUser(_prev: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const p = NewUser.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? '입력값을 확인하세요.' };
  const v = p.data;
  const s = db();
  const rows = await s`insert into profiles (email, display_name, role, password_hash) values (${v.email}, ${v.displayName}, ${v.role}, ${await hashPassword(v.password)})
    on conflict (email) do nothing returning id`;
  if (!rows.length) return { ok: false, message: '이미 등록된 이메일입니다.' };
  await audit(me.id, 'user.create', 'profile', rows[0].id, { email: v.email, role: v.role });
  revalidatePath('/admin/users');
  return { ok: true, message: `${v.email} 계정을 만들었습니다. 비밀번호는 본인에게 따로 전달하세요.` };
}

async function adminCount(excludeId: string) {
  const [{ n }] = await db()`select count(*)::int as n from profiles where role = 'admin' and not disabled and id <> ${excludeId}`;
  return n as number;
}

export async function setUserRole(id: string, role: 'admin' | 'editor') {
  const me = await requireRole('admin');
  if (!UUID.test(id) || !['admin', 'editor'].includes(role)) return { ok: false, message: '잘못된 요청' };
  if (role === 'editor' && (await adminCount(id)) === 0) return { ok: false, message: '마지막 관리자는 편집자로 바꿀 수 없습니다.' };
  await db()`update profiles set role = ${role}, updated_at = now() where id = ${id}`;
  await audit(me.id, 'user.role', 'profile', id, { role });
  revalidatePath('/admin/users');
  return { ok: true, message: '역할을 바꿨습니다.' };
}

export async function setUserDisabled(id: string, disabled: boolean) {
  const me = await requireRole('admin');
  if (!UUID.test(id)) return { ok: false, message: '잘못된 요청' };
  if (id === me.id && disabled) return { ok: false, message: '자기 계정은 비활성화할 수 없습니다.' };
  if (disabled && (await adminCount(id)) === 0) return { ok: false, message: '마지막 관리자는 비활성화할 수 없습니다.' };
  await db()`update profiles set disabled = ${disabled}, updated_at = now() where id = ${id}`;
  await audit(me.id, disabled ? 'user.disable' : 'user.enable', 'profile', id);
  revalidatePath('/admin/users');
  return { ok: true, message: disabled ? '비활성화했습니다.' : '다시 활성화했습니다.' };
}

export async function changeOwnPassword(_prev: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireRole('editor');
  const pw = String(form.get('password') ?? '');
  if (pw.length < 12 || pw.length > 200) return { ok: false, message: '비밀번호는 12자 이상' };
  await db()`update profiles set password_hash = ${await hashPassword(pw)}, updated_at = now() where id = ${me.id}`;
  await audit(me.id, 'user.password', 'profile', me.id);
  return { ok: true, message: '비밀번호를 바꿨습니다.' };
}
