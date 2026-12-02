import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { db } from './db';
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from './session';
import type { Role } from './types';

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
}

const RANK: Record<Role, number> = { editor: 1, admin: 2 };

/** 쿠키 서명 확인 후 DB에서 다시 읽는다(역할 변경·비활성화가 바로 반영되도록). */
export async function currentUser(): Promise<AdminUser | null> {
  const claims = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!claims || !/^[0-9a-f-]{36}$/.test(claims.sub)) return null;
  const [u] = await db()`select id, email, display_name, role from profiles where id = ${claims.sub} and not disabled`;
  return u ? { id: u.id, email: u.email, displayName: u.display_name, role: u.role } : null;
}

/** 모든 관리자 화면·Server Action·Route Handler 맨 앞에서 호출한다(proxy.ts는 1차 방어일 뿐). */
export async function requireRole(min: Role = 'editor'): Promise<AdminUser> {
  const u = await currentUser();
  if (!u) redirect('/admin/login');
  if (RANK[u.role] < RANK[min]) throw new Error('FORBIDDEN');
  return u;
}

export async function clientIp() {
  const h = await headers();
  return (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown';
}

// 로그인 실패 제한(같은 IP+이메일 15분에 5번). 서버 인스턴스별 메모리 — 여러 인스턴스면 각자 센다.
const failures = new Map<string, { n: number; until: number }>();
const WINDOW = 15 * 60 * 1000;
export function loginBlocked(key: string) {
  const f = failures.get(key);
  return Boolean(f && f.n >= 5 && f.until > Date.now());
}
function noteFailure(key: string) {
  const now = Date.now();
  const f = failures.get(key);
  if (!f || f.until < now) failures.set(key, { n: 1, until: now + WINDOW });
  else f.n += 1;
  if (failures.size > 5000) for (const [k, v] of failures) if (v.until < now) failures.delete(k);
}

// 존재하지 않는 계정도 같은 시간만큼 bcrypt 비교(응답 시간으로 가입 여부 추측 방지).
const DUMMY_HASH = '$2b$12$HYlfZt4mQ70gTRUtfe5.BemPc636mYto0ecww.BQXMEmVHGd0pgEO';

export async function attemptLogin(emailRaw: string, password: string): Promise<'ok' | 'invalid' | 'blocked'> {
  const email = emailRaw.trim().toLowerCase().slice(0, 200);
  const key = `${await clientIp()}|${email}`;
  if (loginBlocked(key)) return 'blocked';
  const [u] = await db()`select id, role, password_hash, disabled from profiles where email = ${email}`;
  const ok = await bcrypt.compare(password.slice(0, 200), u?.password_hash ?? DUMMY_HASH);
  if (!u || !ok || u.disabled) {
    noteFailure(key);
    return 'invalid';
  }
  failures.delete(key);
  const token = await signSession({ sub: u.id, role: u.role });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  await audit(u.id, 'login', 'profile', u.id);
  return 'ok';
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}

export async function audit(userId: string | null, action: string, targetType: string, targetId?: string | null, diff?: unknown) {
  await db()`insert into audit_logs (user_id, action, target_type, target_id, diff)
    values (${userId}, ${action}, ${targetType}, ${targetId ?? null}, ${diff === undefined ? null : db().json(diff as never)})`;
}
