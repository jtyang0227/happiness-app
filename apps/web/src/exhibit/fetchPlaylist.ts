import { loadPlaylist, type ExhibitFailure, type ExhibitResult } from './playlist';

const API = process.env.REACT_APP_API_URL ?? 'http://localhost:8080/api';

/** BFF에 먼저 묻고, BFF가 API에 닿지 못하면(잠든 무료 서버 등) 브라우저가 API에 직접 묻는다 — 이 요청이 서버를 깨우기도 한다 */
export async function fetchPlaylist(profileName: string, work: number | null): Promise<ExhibitResult> {
  try {
    const query = work === null ? '' : `?work=${work}`;
    const res = await fetch(`/api/bff/exhibit/${encodeURIComponent(profileName)}${query}`, { signal: AbortSignal.timeout(15000) });
    const body = await res.json();
    if (res.ok) return { ok: true, playlist: body };
    const reason: ExhibitFailure = body.reason;
    if (reason === 'private' || reason === 'notFound') return { ok: false, reason };
  } catch { /* 아래에서 직접 묻는다 */ }
  return loadPlaylist(API, profileName, work, { signal: AbortSignal.timeout(60000) });
}
