import fs from 'node:fs/promises';
import path from 'node:path';
import { LOCAL_ROOT, isSafeStoragePath } from '@/lib/storage';

// 로컬 저장소(.data/uploads)의 이미지 제공. Supabase를 쓰면 이미지는 Supabase 공개 URL로 나가고 이 경로는 쓰이지 않는다.
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const rel = (await ctx.params).path.join('/');
  if (!isSafeStoragePath(rel) || !rel.endsWith('.webp')) return new Response('Not found', { status: 404 });
  const full = path.join(LOCAL_ROOT, rel);
  if (!full.startsWith(LOCAL_ROOT + path.sep)) return new Response('Not found', { status: 404 });
  try {
    const buf = await fs.readFile(full);
    return new Response(new Uint8Array(buf), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
