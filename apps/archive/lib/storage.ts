import fs from 'node:fs/promises';
import path from 'node:path';

// 저장소 어댑터: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY 가 있으면 Supabase Storage, 없으면 로컬 .data/uploads.
const bucket = () => process.env.SUPABASE_STORAGE_BUCKET || 'archive-media';
const supabaseUrl = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const serverKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
const supabaseEnabled = () => Boolean(supabaseUrl() && serverKey());
const authHeaders = () => ({ Authorization: `Bearer ${serverKey()}`, apikey: serverKey() });
export const LOCAL_ROOT = path.resolve(process.cwd(), '.data/uploads');

export function isSafeStoragePath(p: string) {
  return /^[a-z0-9][a-z0-9/_.-]{0,200}$/.test(p) && !p.includes('..') && !p.includes('//');
}

export function publicUrl(storagePath: string) {
  if (supabaseEnabled()) {
    const base = supabaseUrl().replace(/\/$/, '');
    return `${base}/storage/v1/object/public/${bucket()}/${storagePath}`;
  }
  return `/media/${storagePath}`;
}

export async function putObject(storagePath: string, body: Buffer, contentType: string) {
  if (!isSafeStoragePath(storagePath)) throw new Error('invalid storage path');
  if (supabaseEnabled()) {
    const base = supabaseUrl().replace(/\/$/, '');
    const res = await fetch(`${base}/storage/v1/object/${bucket()}/${storagePath}`, {
      method: 'POST',
      headers: {
        ...authHeaders(),
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'x-upsert': 'false',
      },
      body: new Uint8Array(body),
    });
    if (!res.ok) throw new Error(`storage upload failed: ${res.status}`);
    return;
  }
  // Vercel 서버리스 디스크는 요청이 끝나면 사라진다 — 운영에서는 Supabase Storage가 필수.
  if (process.env.VERCEL) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY must be set on Vercel');
  const full = path.join(LOCAL_ROOT, storagePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, body);
}

export async function removeObject(storagePath: string) {
  if (!isSafeStoragePath(storagePath)) return;
  if (supabaseEnabled()) {
    const base = supabaseUrl().replace(/\/$/, '');
    await fetch(`${base}/storage/v1/object/${bucket()}`, {
      method: 'DELETE',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [storagePath] }),
    }).catch(() => {});
    return;
  }
  await fs.rm(path.join(LOCAL_ROOT, storagePath), { force: true });
}
