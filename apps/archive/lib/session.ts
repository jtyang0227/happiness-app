import { SignJWT, jwtVerify } from 'jose';

// 세션 토큰 서명·검증만(DB 없음) — proxy.ts(요청 앞단)와 서버 코드가 함께 쓴다.
export const SESSION_COOKIE = 'archive_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8;
const DEV_SECRET = 'local-dev-session-secret-change-me-0123456789';

function secret() {
  const s = process.env.ARCHIVE_SESSION_SECRET || '';
  if (process.env.NODE_ENV === 'production' && (s.length < 32 || s === DEV_SECRET)) {
    throw new Error('ARCHIVE_SESSION_SECRET must be set to a random value of 32+ characters in production');
  }
  return new TextEncoder().encode(s || DEV_SECRET);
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
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'], audience: 'happiness-archive-admin' });
    if (typeof payload.sub !== 'string' || (payload.role !== 'admin' && payload.role !== 'editor')) return null;
    return { sub: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
