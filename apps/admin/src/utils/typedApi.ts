/**
 * 공유 계약(packages/api-contract)의 어드민 경로 표(AdminApiRoutes)로 부르는 얇은 함수. 키는 'METHOD /경로'.
 *
 *   const page = await adminCall('GET /admin/members', { query: { page: 0, size: 20 } });  // AdminPage<AdminMemberDto>
 *
 * 토큰 첨부·401 처리·오류 메시지는 utils/api.ts 그대로(그 함수를 부른다). apps/web·mobile의 typedApi.ts와 같은 모양.
 */
import type { AdminApiRoutes, PathParams, RouteBody, RouteQuery, RouteRes } from '@happiness/api-contract';
import { deleteApi, getApi, patchApi, postApi, putApi } from './api';

type Key = keyof AdminApiRoutes;
type BaseOpts<K extends Key> = { query?: RouteQuery<AdminApiRoutes, K>; body?: RouteBody<AdminApiRoutes, K> };
type Args<K extends Key> = PathParams<K> extends undefined
  ? [opts?: BaseOpts<K>]
  : [opts: BaseOpts<K> & { params: PathParams<K> }];

export function buildPath(template: string, params?: Record<string, string | number>, query?: Record<string, unknown>) {
  const path = template.replace(/\{(\w+)\}/g, (_, name) => {
    const v = params?.[name];
    if (v == null || v === '') throw new Error(`경로 변수 ${name}가 없습니다`);
    return encodeURIComponent(String(v));
  });
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v != null && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

export async function adminCall<K extends Key>(key: K, ...args: Args<K>): Promise<RouteRes<AdminApiRoutes, K>> {
  const opts = (args[0] ?? {}) as BaseOpts<K> & { params?: Record<string, string | number> };
  const [method, path] = (key as string).split(' ');
  const url = buildPath(path, opts.params, opts.query as Record<string, unknown> | undefined);
  switch (method) {
    case 'GET': return getApi(url);
    case 'POST': return postApi(url, opts.body);
    case 'PUT': return putApi(url, opts.body);
    case 'PATCH': return patchApi(url, opts.body);
    case 'DELETE': return deleteApi(url);
    default: throw new Error(`지원하지 않는 메서드 ${method}`);
  }
}
