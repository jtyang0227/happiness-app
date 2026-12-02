import { NextResponse, type NextRequest } from 'next/server';
import { currentUser, audit } from '@/lib/auth';
import { db } from '@/lib/db';
import { MAX_UPLOAD_BYTES, storeImage } from '@/lib/images';
import { publicUrl } from '@/lib/storage';

export const runtime = 'nodejs';

// 이미지 업로드(관리자). 다른 사이트에서 보낸 요청은 Origin으로 막는다(쿠키는 SameSite=Lax라 한 번 더).
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: 'bad origin' }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ error: '이미지는 15MB 이하만 올릴 수 있습니다.' }, { status: 413 });
  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get('file');
    file = f instanceof File ? f : null;
  } catch {
    return NextResponse.json({ error: '파일을 읽지 못했습니다.' }, { status: 400 });
  }
  if (!file) return NextResponse.json({ error: '파일이 없습니다.' }, { status: 400 });
  try {
    const stored = await storeImage(Buffer.from(await file.arrayBuffer()), 'uploads');
    const alt = String(file.name || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 120);
    const [m] = await db()`insert into media_assets (storage_path, media_type, width, height, blur_data, alt_text, created_by)
      values (${stored.storagePath}, 'image/webp', ${stored.width}, ${stored.height}, ${stored.blur}, ${null}, ${user.id}) returning id`;
    await audit(user.id, 'media.upload', 'media', m.id, { name: alt, bytes: file.size });
    return NextResponse.json({ id: m.id, url: publicUrl(stored.storagePath), width: stored.width, height: stored.height, blur: stored.blur, alt: '' });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : '업로드하지 못했습니다.' }, { status: 400 });
  }
}
