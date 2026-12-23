import type { Agent, HealthResult } from '../types.ts';
import { mask } from '../lib/mask.ts';

/** 이 에이전트가 접속해도 되는 곳. 로그나 설정에 다른 주소가 있어도 접속하지 않는다 */
export const ALLOWED_HOSTS: ReadonlySet<string> = new Set(['happiness-api-ts.onrender.com']);
const LOCAL: ReadonlySet<string> = new Set(['localhost', '127.0.0.1']);

export function isAllowed(url: URL): boolean {
  if (url.username || url.password) return false;
  return LOCAL.has(url.hostname) ? url.protocol === 'http:' : url.protocol === 'https:' && !url.port && ALLOWED_HOSTS.has(url.hostname);
}

/** 잠든 무료 서버는 장애가 아니다(keepalive.yml과 같은 기준) */
export function classify(status: number, routing: string, body: unknown): HealthResult {
  const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const commit = typeof fields['commit'] === 'string' && /^[0-9a-f]{7,40}$/.test(fields['commit']) ? fields['commit'].slice(0, 7) : null;
  if (status === 200 && fields['status'] === 'UP') return { state: 'up', detail: '응답함. DB와 Redis 상태는 이 주소로 알 수 없음', commit };
  if (status === 429 || routing === 'no-deploy' || routing.startsWith('hibernate-')) return { state: 'sleeping', detail: `잠들어 있음 (${status} ${mask(routing)})`, commit: null };
  return { state: 'down', detail: `정상 응답이 아님 (${status})`, commit };
}

/** 준비 상태(DB·Redis)를 더한다. 그 주소가 없는 예전 버전이면 결과를 그대로 둔다 */
export function withReadiness(base: HealthResult, status: number, body: unknown): HealthResult {
  const { db, redis } = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  if (status !== 200 && status !== 503) return base;
  if (db === 'DOWN') return { ...base, state: 'down', detail: '서버는 켜져 있지만 DB에 연결하지 못함' };
  if (db !== 'UP') return base;
  return { ...base, detail: redis === 'DOWN' ? 'DB 정상, Redis 연결 안 됨(앱은 계속 동작)' : redis === 'UP' ? 'DB와 Redis 정상' : 'DB 정상, Redis는 쓰지 않음' };
}

export const healthAgent: Agent<{ url: string }, HealthResult> = {
  name: 'health',
  async run({ url }, ctx) {
    const target = new URL('/actuator/health', url);
    if (!isAllowed(target)) {
      ctx.audit({ action: 'http-get', target: target.hostname, outcome: 'refused' });
      throw new Error('허용 목록에 없는 주소');
    }
    try {
      // 잠든 서버가 깨는 데 1~2분 걸린다
      const res = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(90_000) });
      const body: unknown = await res.json().catch(() => null);
      const result = classify(res.status, res.headers.get('x-render-routing') ?? '', body);
      ctx.audit({ action: 'http-get', target: target.host, outcome: 'ok' });
      if (result.state !== 'up') return result;
      const ready = await fetch(new URL('/actuator/health/readiness', url), { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
      const readyBody: unknown = await ready.json().catch(() => null);
      ctx.audit({ action: 'http-get', target: `${target.host} readiness`, outcome: 'ok' });
      return withReadiness(result, ready.status, readyBody);
    } catch (e) {
      ctx.audit({ action: 'http-get', target: target.host, outcome: 'failed' });
      return { state: 'down', detail: `연결 실패 (${e instanceof Error ? e.name : '알 수 없음'})`, commit: null };
    }
  },
};
