import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { fail } from './api-response.js';
import { ErrorCode } from './app-error.js';
import { clientIp } from './client-ip.js';

/**
 * Spring filter/IpBlockFilter·interceptor/ApiAccessInterceptor를 같은 값으로 옮긴 것.
 * - IP 차단: Redis `ipblock:{ip}` 키가 있으면 403. 차단된 IP는 10초, 차단 안 된 IP는 60초 기억해 Redis(Upstash) 명령을 아낀다.
 *   Redis가 없거나 죽으면 통과(Spring과 같은 fail-open). OPTIONS(preflight)는 CORS 처리를 위해 건너뛴다.
 * - 스캐너 차단: `/api/**`에서 알려진 스캐너 User-Agent면 403.
 */
const log = new Logger('Security');
const BLOCK_TTL_MS = 10_000;
const ALLOW_TTL_MS = 60_000;
const ALLOW_CACHE_MAX = 10_000;
const BLOCKED_AGENTS = ['sqlmap', 'nikto', 'nmap', 'masscan', 'zgrab'];

const deny = (res: Response) =>
  res.status(ErrorCode.FORBIDDEN.status).type('application/json')
    .send(JSON.stringify(fail(ErrorCode.FORBIDDEN.code, ErrorCode.FORBIDDEN.message)));

export function ipBlockMiddleware(isBlocked: (ip: string) => Promise<boolean>) {
  const blocked = new Map<string, number>();
  const allowed = new Map<string, number>();
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'OPTIONS') return next();
    const ip = clientIp(req);
    const now = Date.now();
    const b = blocked.get(ip);
    let hit = b != null && now < b;
    if (!hit) {
      if (b != null) blocked.delete(ip);
      const a = allowed.get(ip);
      if (a == null || now >= a) {
        hit = await isBlocked(ip).catch(() => false);
        if (hit) { blocked.set(ip, now + BLOCK_TTL_MS); allowed.delete(ip); }
        else { if (allowed.size >= ALLOW_CACHE_MAX) allowed.clear(); allowed.set(ip, now + ALLOW_TTL_MS); }
      }
    }
    if (hit) {
      log.warn(`[IP_BLOCK] 차단된 IP 접근 - ip=${ip}, URI=${req.originalUrl}`);
      return deny(res);
    }
    next();
  };
}

export function scannerBlockMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api/')) return next();
  const ua = String(req.headers['user-agent'] ?? '').toLowerCase();
  if (ua && BLOCKED_AGENTS.some((a) => ua.includes(a))) {
    log.warn(`[SECURITY] 차단된 User-Agent 감지 - agent: ${req.headers['user-agent']}, IP: ${clientIp(req)}`);
    return deny(res);
  }
  next();
}
