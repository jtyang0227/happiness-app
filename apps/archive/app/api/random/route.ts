import { NextResponse, type NextRequest } from 'next/server';
import { randomArchives } from '@/lib/queries/archives';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const exclude = (req.nextUrl.searchParams.get('exclude') ?? '').split(',').slice(0, 50);
  const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get('limit')) || 1, 1), 12);
  const items = await randomArchives(limit, exclude);
  return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
}
