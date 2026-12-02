import { NextResponse, type NextRequest } from 'next/server';
import { parseArchiveParams } from '@/lib/archive-params';
import { listArchives } from '@/lib/queries/archives';

export const dynamic = 'force-dynamic';

// 공개 목록(더 보기·무한 스크롤용). published 자료만.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const p = parseArchiveParams(sp);
  const offset = Math.min(Math.max(Number(sp.get('offset')) || 0, 0), 10_000);
  const limit = Math.min(Math.max(Number(sp.get('limit')) || 30, 1), 60);
  const res = await listArchives({ ...p, offset, limit });
  return NextResponse.json(res, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } });
}
