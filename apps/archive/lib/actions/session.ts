'use server';
import { redirect } from 'next/navigation';
import { attemptLogin, logout } from '../auth';
import type { ActionState } from './common';

export async function loginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const email = String(form.get('email') ?? '');
  const password = String(form.get('password') ?? '');
  if (!email || !password) return { ok: false, message: '이메일과 비밀번호를 입력하세요.' };
  const r = await attemptLogin(email, password);
  if (r === 'blocked') return { ok: false, message: '로그인 시도가 너무 많습니다. 15분 뒤 다시 시도하세요.' };
  if (r === 'invalid') return { ok: false, message: '이메일 또는 비밀번호가 맞지 않습니다.' };
  redirect('/admin');
}

export async function logoutAction() {
  await logout();
  redirect('/admin/login');
}
