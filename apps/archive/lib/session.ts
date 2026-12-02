import { SignJWT, jwtVerify } from 'jose';

// 세션 토큰 서명·검증만(DB 없음) — proxy.ts(요청 앞단)와 서버 코드가 함께 쓴다.
export const SESSION_COOKIE = 'archive_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8;
const DEV_SECRET = 'local-dev-session-secret-change-me-0123456789';

// 서명 키: ARCHIVE_SESSION_SECRET, 없으면 Supabase 서버 키에서 파생(Vercel–Supabase 연동은 이 값을 자동으로 넣어 준다).
// 파생 규칙은 scripts/predeploy.mjs 와 같아야 한다.
function baseSecret() {
  const s = process.env.ARCHIVE_SESSION_SECRET || '';
  if (s) return { value: s, derived: false };
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (k.length >= 32) return { value: k, derived: true };
  return { value: '', derived: false };
}

async function hmacHex(key: string, label: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(label)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

let cached: Promise<Uint8Array> | null = null;
function secret(): Promise<Uint8Array> {
  if (cached) return cached;
  const { value, derived } = baseSecret();
  if (process.env.NODE_ENV === 'production' && (value.length < 32 || value === DEV_SECRET)) {
    throw new Error('ARCHIVE_SESSION_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be set in production');
  }
  cached = derived
    ? hmacHex(value, 'happiness-archive-session-v1').then((h) => new TextEncoder().encode(h))
    : Promise.resolve(new TextEncoder().encode(value || DEV_SECRET));
  return cached;
}

/** 첫 관리자 만들기 화면의 일회용 코드(배포 빌드 로그에 출력). */
export async function setupCode() {
  const { value } = baseSecret();
  const h = await hmacHex(value || DEV_SECRET, 'happiness-archive-setup-code-v1');
  return h.slice(0, 16).toUpperCase().match(/.{4}/g)!.join('-');
}

export interface SessionClaims {
  sub: string;
  role: 'admin' | 'editor';
}

export async function signSession(c: SessionClaims) {
  return new SignJWT({ role: c.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(c.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .setAudience('happiness-archive-admin')
    .sign(await secret());
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await secret(), { algorithms: ['HS256'], audience: 'happiness-archive-admin' });
    if (typeof payload.sub !== 'string' || (payload.role !== 'admin' && payload.role !== 'editor')) return null;
    return { sub: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
