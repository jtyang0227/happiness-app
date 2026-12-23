import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** 배포 뒤 자동 점검(.github/workflows/web-guard.yml)이 "운영이 정말 이 커밋인지" 확인하는 곳. now는 전시 화면끼리 시계를 맞추는 데 쓴다 */
export function GET() {
  return NextResponse.json(
    { status: 'UP', commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null, now: Date.now() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
