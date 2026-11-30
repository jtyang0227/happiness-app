import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * packages/api-contract/routes.d.ts의 경로가 Nest 컨트롤러에 실제로 있는지 확인한다.
 * 클라이언트는 이 표에 있는 경로만 타입 있게 부를 수 있으므로, 여기서 서버 쪽까지 막으면
 * "없는 경로 호출"(예: 예전 bookingApi.getMyBookings()의 /booking/my)이 빌드·테스트에서 잡힌다.
 *
 * 데코레이터를 정적으로 읽는다(서버·DB 불필요). `@Controller('api/x')` 다음에 나오는 `@Get('y')` 등을 그 컨트롤러 경로로 본다.
 */
const root = resolve(import.meta.dirname, '../..');
const METHODS = ['Get', 'Post', 'Put', 'Patch', 'Delete'] as const;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'generated' ? [] : walk(p);
    return p.endsWith('.controller.ts') || p.endsWith('.controllers.ts') ? [p] : [];
  });
}

const norm = (path: string) =>
  '/' + path.split('/').filter(Boolean).map((s) => (s.startsWith(':') || /^\{.+\}$/.test(s) ? '*' : s)).join('/');

export function nestRoutes(dir: string): Set<string> {
  const routes = new Set<string>();
  const re = /@(Controller|Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?/g;
  for (const file of walk(dir)) {
    let prefix: string | null = null;
    for (const m of readFileSync(file, 'utf8').matchAll(re)) {
      const [, kind, arg = ''] = m;
      if (kind === 'Controller') { prefix = arg; continue; }
      if (prefix == null || !(METHODS as readonly string[]).includes(kind)) continue;
      routes.add(`${kind.toUpperCase()} ${norm(`${prefix}/${arg}`)}`);
    }
  }
  return routes;
}

function contractKeys(iface: string): string[] {
  const src = readFileSync(resolve(root, '../../packages/api-contract/routes.d.ts'), 'utf8');
  const start = src.indexOf(`export interface ${iface} {`);
  expect(start, iface).toBeGreaterThan(-1);
  const body = src.slice(start, src.indexOf('\n}', start));
  return [...body.matchAll(/^\s*'([A-Z]+ \/[^']*)':/gm)].map((m) => m[1]);
}

describe('api-contract 경로 표 ↔ Nest 컨트롤러', () => {
  const app = nestRoutes(join(root, 'src'));

  it('스캔이 동작한다', () => {
    expect(app.has('GET /api/booking')).toBe(true);
    expect(app.has('PUT /api/booking/*/checklist')).toBe(true);
  });

  it.each([
    ['ApiRoutes', contractKeys('ApiRoutes')],
    ['AdminApiRoutes', contractKeys('AdminApiRoutes')],
  ])('%s의 모든 경로가 서버에 있다', (_name, keys) => {
    expect(keys.length).toBeGreaterThan(0);
    const missing = keys.filter((k) => {
      const [method, path] = k.split(' ');
      return !app.has(`${method} ${norm(`/api${path}`)}`);
    });
    expect(missing).toEqual([]);
  });

  it('없는 경로는 잡아낸다', () => {
    expect(app.has(`GET ${norm('/api/booking/my')}`)).toBe(false);
  });
});
