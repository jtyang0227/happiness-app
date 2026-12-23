import { NextResponse, type NextRequest } from 'next/server';
import { loadPlaylist } from '../../../../../src/exhibit/playlist';
import { parseWorkId } from '../../../../../src/exhibit/options';

/**
 * BFF — 전시 모드용. 포트폴리오와 작업 상세를 한 번에 받아 필요한 칸만 내려 준다(연락처·통계·EXIF 제외).
 * 응답은 Vercel CDN이 1분 들고 있어, 화면을 여러 대 켜도 API는 1분에 한 번만 불린다.
 */
const API = process.env.REACT_APP_API_URL ?? 'http://localhost:8080/api';
const TIMEOUT_MS = 8000;
// 비공개·없음도 같은 길이로 저장해야 공개 → 비공개 전환이 저장된 옛 목록을 밀어낸다
const CACHED = 'public, max-age=0, s-maxage=60, stale-while-revalidate=60';

export async function GET(request: NextRequest, { params }: { params: Promise<{ profileName: string }> }) {
  const { profileName } = await params;
  const rawWork = request.nextUrl.searchParams.get('work');
  const work = parseWorkId(rawWork);
  if (profileName.length > 60 || (rawWork !== null && work === null)) return fail(404, 'notFound', CACHED);

  const result = await loadPlaylist(API, profileName, work, {
    cache: 'no-store',
    headers: { 'User-Agent': 'happiness-web-bff' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (result.ok) return NextResponse.json(result.playlist, { headers: { 'Cache-Control': CACHED } });
  if (result.ok === false && result.reason === 'private') return fail(403, 'private', CACHED);
  if (result.ok === false && result.reason === 'notFound') return fail(404, 'notFound', CACHED);
  return fail(503, 'unavailable', 'no-store');
}

const fail = (status: number, reason: string, cache: string) =>
  NextResponse.json({ reason }, { status, headers: { 'Cache-Control': cache } });
