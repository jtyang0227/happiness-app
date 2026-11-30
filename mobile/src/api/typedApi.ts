/**
 * 공유 계약(packages/api-contract)의 경로 표로 부르는 얇은 함수. 키는 'METHOD /경로'.
 *
 *   const res = await apiCall('GET /auth/check-email', { query: { email } });   // res: ApiResponse<AvailabilityResponse>
 *   const list = await apiCall('GET /booking');                                 // list: BookingResponse[] (래퍼 없음)
 *
 * 없는 경로·틀린 응답 필드·잘못 고른 래퍼는 타입 오류가 된다. 인터셉터(토큰·재발급)는 apiClient 그대로.
 * 같은 파일이 apps/web, apps/admin(fetch 기반)에도 있다 — 런타임 코드는 공유하지 않는다(계약은 타입만).
 */
import type { AxiosRequestConfig } from 'axios';
import type { ApiRoutes, PathParams, RouteBody, RouteQuery, RouteRes } from '@happiness/api-contract';
import apiClient from './apiClient';

type Key = keyof ApiRoutes;
type BaseOpts<K extends Key> = { query?: RouteQuery<ApiRoutes, K>; body?: RouteBody<ApiRoutes, K>; config?: AxiosRequestConfig };
type Args<K extends Key> = PathParams<K> extends undefined
  ? [opts?: BaseOpts<K>]
  : [opts: BaseOpts<K> & { params: PathParams<K> }];

/** '/booking/{id}/checklist' + { id: 3 } → '/booking/3/checklist' */
export function buildPath(template: string, params?: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, name) => {
    const v = params?.[name];
    if (v == null || v === '') throw new Error(`경로 변수 ${name}가 없습니다`);
    return encodeURIComponent(String(v));
  });
}

export async function apiCall<K extends Key>(key: K, ...args: Args<K>): Promise<RouteRes<ApiRoutes, K>> {
  const opts = (args[0] ?? {}) as BaseOpts<K> & { params?: Record<string, string | number> };
  const [method, path] = (key as string).split(' ');
  const res = await apiClient.request({
    ...opts.config,
    method,
    url: buildPath(path, opts.params),
    params: opts.query,
    data: opts.body,
  });
  return res.data;
}
