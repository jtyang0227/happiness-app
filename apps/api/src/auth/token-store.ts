import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createHash } from 'crypto';
import { createClient, RedisClientType } from 'redis';
import { JwtService } from './jwt.service.js';

/**
 * Spring RefreshTokenStore·TokenBlacklistService와 같은 Redis 키(`rt:{회원}:{기기}`, `bl:{jti}`) — 운영에서 같은 Upstash를
 * 쓰면 두 서버가 서로의 리프레시 토큰·로그아웃을 그대로 인정한다. REDIS_URL이 없거나 Redis가 죽으면 Spring처럼 통과(fail-open).
 */
@Injectable()
export class TokenStore implements OnModuleDestroy {
  private readonly log = new Logger('TokenStore');
  private client: RedisClientType | null = null;
  private connecting: Promise<RedisClientType | null> | null = null;

  constructor(private readonly jwt: JwtService) {}

  /** 연결된 Redis 클라이언트(없거나 실패하면 null) — SharedLimitService도 쓴다 */
  async redis(): Promise<RedisClientType | null> {
    if (this.client?.isReady) return this.client;
    const url = process.env.REDIS_URL;
    if (!url) return null;
    if (!this.connecting) {
      const c = createClient({ url, socket: { reconnectStrategy: false, connectTimeout: 2000 } }) as RedisClientType;
      c.on('error', (e) => this.log.debug(`Redis 오류: ${e.message}`));
      this.connecting = c.connect().then(() => (this.client = c)).catch((e) => {
        this.log.debug(`Redis 연결 실패: ${e.message}`);
        return null;
      }).finally(() => { this.connecting = null; });
    }
    return this.connecting;
  }

  private key(memberId: number, deviceId: string) {
    return `rt:${memberId}:${deviceId || 'default'}`;
  }

  async saveRefresh(memberId: number, deviceId: string, token: string) {
    try { await (await this.redis())?.set(this.key(memberId, deviceId), token, { PX: this.jwt.refreshTtlMs }); }
    catch (e) { this.log.debug(`리프레시 토큰 저장 스킵: ${(e as Error).message}`); }
  }

  /**
   * 저장된 값이 원문이거나 그 SHA-256(hex)이면 true — Rust 앞단(apps/api-rs)은 해시로 저장한다.
   * Redis가 없거나 죽었으면 true(fail-open)
   */
  async isValidRefresh(memberId: number, deviceId: string, token: string): Promise<boolean> {
    try {
      const r = await this.redis();
      if (!r) return true;
      const v = await r.get(this.key(memberId, deviceId));
      return v != null && (v === token || v === createHash('sha256').update(token).digest('hex'));
    } catch { return true; }
  }

  async deleteRefresh(memberId: number, deviceId: string) {
    try { await (await this.redis())?.del(this.key(memberId, deviceId)); } catch { /* fail-open */ }
  }

  async deleteAllRefresh(memberId: number) {
    try {
      const r = await this.redis();
      if (!r) return;
      const keys = await r.keys(`rt:${memberId}:*`);
      if (keys.length) await r.del(keys);
    } catch { /* fail-open */ }
  }

  /** 이 기기만 남기고 같은 회원의 다른 기기 리프레시 토큰을 지운다(비밀번호 변경 뒤) */
  async deleteOtherRefresh(memberId: number, keepDevice: string) {
    try {
      const r = await this.redis();
      if (!r) return;
      const keep = this.key(memberId, keepDevice);
      const keys = (await r.keys(`rt:${memberId}:*`)).filter((k) => k !== keep);
      if (keys.length) await r.del(keys);
    } catch { /* fail-open */ }
  }

  async blacklist(jti: string, ttlMs: number) {
    if (ttlMs <= 0) return;
    try { await (await this.redis())?.set(`bl:${jti}`, '1', { PX: ttlMs }); } catch { /* fail-open */ }
  }

  /** Spring IpBlockFilter와 같은 키 `ipblock:{ip}` — Redis 없음·장애 시 false(통과) */
  async isIpBlocked(ip: string): Promise<boolean> {
    try { return ((await (await this.redis())?.exists(`ipblock:${ip}`)) ?? 0) > 0; } catch { return false; }
  }

  /**
   * 이 회원의 지금까지 발급된 access token을 거절한다(비밀번호 변경·재설정, 모든 기기 로그아웃 — 2026-12-13).
   * 기기별 jti를 모르니 "이 시각(초) 전에 발급된 토큰은 거절"을 access 수명 동안만 기록한다. keepJti는 지금 쓰는 기기의 토큰.
   */
  async revokeAccessBefore(memberId: number, keepJti?: string) {
    const sec = Math.floor(Date.now() / 1000);
    try { await (await this.redis())?.set(`pwdcut:${memberId}`, `${sec}:${keepJti ?? ''}`, { PX: this.jwt.accessTtlMs }); }
    catch { /* fail-open */ }
  }

  /**
   * 로그아웃한 토큰(`bl:{jti}`)이거나 revokeAccessBefore 이전에 발급된 토큰이면 true. 두 키를 MGET 한 번으로 읽어
   * 요청당 Redis 명령 수는 예전(EXISTS 한 번)과 같다. Redis 없음·장애 시 false(통과, fail-open).
   */
  async isAccessRevoked(claims: { jti?: string; sub?: string; iat?: number }): Promise<boolean> {
    try {
      const r = await this.redis();
      if (!r) return false;
      const bl = `bl:${claims.jti ?? ''}`;
      let values: (string | null)[];
      try {
        values = await r.mGet([bl, `pwdcut:${claims.sub ?? ''}`]);
      } catch {
        // 여러 키 명령을 못 쓰는 Redis라도 로그아웃 검사는 그대로
        return claims.jti ? (await r.exists(bl)) > 0 : false;
      }
      if (claims.jti && values[0]) return true;
      return isBeforeCut(values[1], claims);
    } catch { return false; }
  }

  async onModuleDestroy() {
    await this.client?.quit().catch(() => undefined);
  }
}

/** `pwdcut` 값("초:남길jti")보다 먼저 발급된 토큰이면 true — 같은 초에 발급된 토큰은 통과(초 단위 iat의 한계) */
export function isBeforeCut(cut: string | null | undefined, claims: { jti?: string; iat?: number }): boolean {
  if (!cut) return false;
  const i = cut.indexOf(':');
  const sec = Number(i < 0 ? cut : cut.slice(0, i));
  const keep = i < 0 ? '' : cut.slice(i + 1);
  if (!Number.isFinite(sec) || typeof claims.iat !== 'number') return false;
  if (keep && claims.jti === keep) return false;
  return claims.iat < sec;
}
