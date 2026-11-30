import { createClient } from 'redis';
import { describe, expect, it } from 'vitest';
import { call } from './helpers.js';

// Spring IpBlockFilter·ApiAccessInterceptor와 같은 동작인지 — 양쪽 서버에 같은 테스트
describe('IP 차단·스캐너 차단', () => {
  it('알려진 스캐너 User-Agent는 /api/**에서 403 B001', async () => {
    const r = await call('GET', '/api/photos', { headers: { 'User-Agent': 'sqlmap/1.7' } });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ success: false, code: 'B001' });
    expect((await call('GET', '/api/photos')).status).toBe(200);
  });

  it('Redis ipblock:{ip}가 있으면 그 IP만 403 (Redis 없으면 건너뜀)', async () => {
    const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
    const redis = createClient({ url, socket: { reconnectStrategy: false, connectTimeout: 1000 } });
    try { await redis.connect(); } catch { return; }
    const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    try {
      await redis.set(`ipblock:${ip}`, '1', { PX: 60_000 });
      const blocked = await call('GET', '/api/photos', { headers: { 'X-Forwarded-For': ip } });
      expect(blocked.status).toBe(403);
      expect(blocked.body).toMatchObject({ success: false, code: 'B001' });
      expect((await call('GET', '/api/photos')).status).toBe(200);
    } finally {
      await redis.del(`ipblock:${ip}`);
      await redis.quit();
    }
  });
});
