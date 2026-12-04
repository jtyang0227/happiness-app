/**
 * 예매처 시각 맞추기(PLANNING_ticket-assist-v2.md P0-1).
 * 예매 링크의 호스트가 허용 목록에 있을 때만, 그 호스트의 첫 화면에 HEAD를 한 번 보내 응답 `Date` 헤더를 읽는다.
 * 페이지 내용·로그인·대기열·좌석 화면에는 접근하지 않는다. `Date`는 초 단위라 정확도는 약 ±1초.
 */
export const VENDOR_HOSTS = ['melon.com', 'ticketlink.co.kr', 'interpark.com', 'nol.com', 'yes24.com'] as const;
const CACHE_MS = 30_000;
const TIMEOUT_MS = 2_000;

export interface VendorTime {
  available: boolean;
  /** 확인한 호스트(허용 목록 밖이면 null) */
  host: string | null;
  /** 예매처 시계 - 우리 서버 시계(ms). 양수면 예매처가 앞섬 */
  offsetMs: number | null;
}

/** 허용 목록에 있는 https/http 주소면 호스트(소문자), 아니면 null */
export function allowedVendorHost(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.port && u.port !== '443' && u.port !== '80') return null;
  const host = u.hostname.toLowerCase();
  return VENDOR_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ? host : null;
}

/**
 * 보낸 시각 t0·받은 시각 t1·Date 헤더로 차이 계산. Date는 초를 버리므로 평균 0.5초를 더하고,
 * 왕복의 가운데를 예매처가 응답한 순간으로 본다.
 */
export function offsetFromDate(dateHeader: string | null, t0: number, t1: number): number | null {
  if (!dateHeader) return null;
  const vendor = Date.parse(dateHeader);
  if (Number.isNaN(vendor)) return null;
  if (t1 - t0 > TIMEOUT_MS) return null;
  return Math.round(vendor + 500 - (t0 + t1) / 2);
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const cache = new Map<string, { at: number; value: VendorTime }>();

/** 같은 호스트는 30초 동안 다시 묻지 않는다(예매처에 부담을 주지 않게) */
export async function readVendorTime(url: string | null | undefined, fetcher: Fetcher = fetch, now = Date.now): Promise<VendorTime> {
  const host = allowedVendorHost(url);
  if (!host) return { available: false, host: null, offsetMs: null };
  const hit = cache.get(host);
  if (hit && now() - hit.at < CACHE_MS) return hit.value;
  let value: VendorTime = { available: false, host, offsetMs: null };
  try {
    const t0 = now();
    const res = await fetcher(`https://${host}/`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const t1 = now();
    const offsetMs = offsetFromDate(res.headers.get('date'), t0, t1);
    if (offsetMs != null) value = { available: true, host, offsetMs };
  } catch {
    // 시간 초과·접속 실패 — 우리 서버 시각으로 대신한다
  }
  cache.set(host, { at: now(), value });
  return value;
}

/** 테스트용 */
export function clearVendorTimeCache() { cache.clear(); }
