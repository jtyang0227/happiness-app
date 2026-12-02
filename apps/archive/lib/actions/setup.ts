'use server';
import { timingSafeEqual } from 'node:crypto';
import { redirect } from 'next/navigation';
import { db } from '../db';
import { attemptKey, attemptLogin, audit, clientIp, hashPassword, loginBlocked, noteFailure } from '../auth';
import { setupCode } from '../session';
import type { ActionState } from './common';

/** 활성 관리자가 한 명도 없을 때만 true — 첫 관리자 만들기 화면을 여는 조건. */
export async function needsSetup() {
  const [r] = await db()`select count(*)::int as n from profiles where role = 'admin' and not disabled`;
  return r.n === 0;
}

function sameCode(a: string, b: string) {
  const x = Buffer.from(a.replace(/[^0-9A-F]/gi, '').toUpperCase());
  const y = Buffer.from(b.replace(/[^0-9A-F]/gi, '').toUpperCase());
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function setupAdminAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const code = String(form.get('code') ?? '');
  const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 200);
  const password = String(form.get('password') ?? '');
  const confirm = String(form.get('confirm') ?? '');
  const key = attemptKey(await clientIp(), 'setup');
  if (await loginBlocked(key)) return { ok: false, message: '시도가 너무 많습니다. 15분 뒤 다시 시도하세요.' };
  if (!sameCode(code, await setupCode())) {
    await noteFailure(key);
    return { ok: false, message: '설정 코드가 맞지 않습니다.' };
  }
  const allowed = (process.env.ARCHIVE_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: '이메일 형식이 아닙니다.' };
  if (allowed && email !== allowed) return { ok: false, message: '이 사이트에 지정된 관리자 이메일이 아닙니다.' };
  if (password.length < 12) return { ok: false, message: '비밀번호는 12자 이상이어야 합니다.' };
  if (password !== confirm) return { ok: false, message: '비밀번호 확인이 다릅니다.' };

  const hash = await hashPassword(password);
  const created = await db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(42001)`;
    const [r] = await tx`select count(*)::int as n from profiles where role = 'admin' and not disabled`;
    if (r.n > 0) return null;
    const [u] = await tx`insert into profiles (email, display_name, role, password_hash)
      values (${email}, 'Archive Admin', 'admin', ${hash})
      on conflict (email) do update set role = 'admin', disabled = false, password_hash = excluded.password_hash
      returning id`;
    return u.id as string;
  });
  if (!created) return { ok: false, message: '이미 관리자가 있습니다. 로그인 화면을 이용하세요.' };
  await audit(created, 'setup_first_admin', 'profile', created);
  await attemptLogin(email, password);
  redirect('/admin');
}
