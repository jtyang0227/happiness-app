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

  /** 모든 기기의 리프레시 토큰 삭제 — keepDeviceId가 있으면 그 기기만 남긴다(비밀번호를 바꾼 기기) */
  async deleteAllRefresh(memberId: number, keepDeviceId?: string) {
    try {
      const r = await this.redis();
      if (!r) return;
      const keep = keepDeviceId != null ? this.key(memberId, keepDeviceId) : null;
      const keys = (await r.keys(`rt:${memberId}:*`)).filter((k) => k !== keep);
      if (keys.length) await r.del(keys);
    } catch { /* fail-open */ }
  }

  /**
   * 이 회원에게 지금까지 발급된 access token을 모두 무효로 — `tv:{회원}` = 지금(초). 가드가 iat < tv인 토큰을 거절한다.
   * 비밀번호 변경·정지·모든 기기 로그아웃에서 쓴다(Rust 앞단과 같은 키).
   */
  async revokeAccessTokens(memberId: number) {
    try {
      await (await this.redis())?.set(`tv:${memberId}`, String(Math.floor(Date.now() / 1000)), { PX: Math.max(1000, this.jwt.accessTtlMs) });
    } catch { /* fail-open */ }
  }

  /** 로그아웃한 토큰(`bl:{jti}`)이거나 일괄 무효화 이전에 발급된 토큰이면 true — 명령 1번(MGET). Redis 오류는 false */
  async isRevoked(jti: string | undefined, memberId: number, iat: number | undefined): Promise<boolean> {
    try {
      const r = await this.redis();
      if (!r) return false;
      const keys = [`tv:${Number.isFinite(memberId) ? memberId : -1}`];
      if (jti) keys.push(`bl:${jti}`);
      const [tv, bl] = await r.mGet(keys);
      if (bl != null) return true;
      const t = tv == null ? NaN : Number.parseInt(tv, 10);
      return Number.isFinite(t) && (iat ?? 0) < t;
    } catch { return false; }
  }

  async blacklist(jti: string, ttlMs: number) {
    if (ttlMs <= 0) return;
    try { await (await this.redis())?.set(`bl:${jti}`, '1', { PX: ttlMs }); } catch { /* fail-open */ }
  }

  /** Spring IpBlockFilter와 같은 키 `ipblock:{ip}` — Redis 없음·장애 시 false(통과) */
  async isIpBlocked(ip: string): Promise<boolean> {
    try { return ((await (await this.redis())?.exists(`ipblock:${ip}`)) ?? 0) > 0; } catch { return false; }
  }

  async onModuleDestroy() {
    await this.client?.quit().catch(() => undefined);
  }
}
