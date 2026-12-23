import type { PortfolioResponse, SeriesResponse } from '@happiness/api-contract';

/** 전시 모드가 받는 목록 — 연락처·통계 같은 건 뺀, 사진을 거는 데 필요한 칸만 */
/** ratio = 가로 ÷ 세로(사진을 올릴 때 서버가 실제 크기로 정한 `imageRatio`). 모르면 없음 */
export interface ExhibitPhoto { id: number; src: string; title: string; ratio?: number }

/** "4:5" → 0.8 */
export function parseRatio(raw: string | null | undefined): number | undefined {
  const m = /^(\d{1,3}):(\d{1,3})$/.exec(raw ?? '');
  const ratio = m ? Number(m[1]) / Number(m[2]) : NaN;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : undefined;
}
export interface ExhibitWork { id: number; title: string; photoCount: number }
export interface ExhibitPlaylist {
  profileName: string;
  artist: string;
  /** 고른 작업. 전체를 걸 때는 null */
  work: { id: number; title: string } | null;
  works: ExhibitWork[];
  photos: ExhibitPhoto[];
}

/** 업스트림 두 응답(포트폴리오 + 고른 작업)을 목록 하나로. 작업이 이 작가 것이 아니면 null. BFF와 브라우저(BFF 실패 때)가 같이 쓴다 */
export function toPlaylist(portfolio: PortfolioResponse, work: SeriesResponse | null): ExhibitPlaylist | null {
  if (work && work.memberId !== portfolio.member.id) return null;
  const source = work ? work.photos ?? [] : portfolio.photos;
  const seen = new Set<number>();
  const photos: ExhibitPhoto[] = [];
  for (const p of source) {
    if (seen.has(p.id) || !/^https?:\/\//.test(p.imageUrl ?? '')) continue;
    seen.add(p.id);
    const ratio = parseRatio(p.imageRatio);
    photos.push({ id: p.id, src: p.imageUrl, title: p.title ?? '', ...(ratio ? { ratio } : null) });
  }
  return {
    profileName: portfolio.member.profileName ?? '',
    artist: portfolio.member.name ?? '',
    work: work ? { id: work.id, title: work.title } : null,
    works: portfolio.series.filter((s) => s.photoCount > 0).map((s) => ({ id: s.id, title: s.title, photoCount: s.photoCount })),
    photos,
  };
}

export type ExhibitFailure = 'private' | 'notFound' | 'unavailable';
export type ExhibitResult = { ok: true; playlist: ExhibitPlaylist } | { ok: false; reason: ExhibitFailure };

/** 앱 API에서 받아 묶는다. 주소·fetch 옵션만 다르고 서버와 브라우저가 같은 규칙을 쓴다 */
export async function loadPlaylist(apiUrl: string, profileName: string, workId: number | null, init: RequestInit): Promise<ExhibitResult> {
  const get = (path: string) => fetch(`${apiUrl}${path}`, init);
  try {
    const [p, w] = await Promise.all([
      get(`/portfolio/${encodeURIComponent(profileName)}`),
      workId === null ? null : get(`/series/${workId}`),
    ]);
    if (p.status === 403) return { ok: false, reason: 'private' };
    if (p.status === 404 || w?.status === 404) return { ok: false, reason: 'notFound' };
    if (!p.ok || (w && !w.ok)) return { ok: false, reason: 'unavailable' };
    const playlist = toPlaylist(await p.json(), w ? await w.json() : null);
    return playlist ? { ok: true, playlist } : { ok: false, reason: 'notFound' };
  } catch {
    return { ok: false, reason: 'unavailable' };   // 시간 초과·연결 끊김·JSON이 아닌 응답(잠든 서버의 안내 화면)
  }
}
