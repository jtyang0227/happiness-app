// Supabase Storage 버킷 준비(멱등): 공개 읽기, 10MB, 이미지 형식만. 쓰기는 서버(service_role)만 한다.
// 사용: node --env-file=.env.production.local scripts/setup-storage.mjs
import { loadEnv } from './env.mjs';

loadEnv();
const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'archive-media';
if (!base || !key) { console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY가 없습니다'); process.exit(1); }

const headers = { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' };
const body = {
  id: bucket,
  name: bucket,
  public: true,
  file_size_limit: 10 * 1024 * 1024,
  allowed_mime_types: ['image/webp', 'image/jpeg', 'image/png', 'image/avif'],
};

const got = await fetch(`${base}/storage/v1/bucket/${bucket}`, { headers });
if (got.ok) {
  const res = await fetch(`${base}/storage/v1/bucket/${bucket}`, { method: 'PUT', headers, body: JSON.stringify(body) });
  if (!res.ok) { console.error('버킷 설정 변경 실패', res.status, await res.text()); process.exit(1); }
  console.log(`bucket "${bucket}" already exists — settings updated (public, 10MB, images only)`);
} else {
  const res = await fetch(`${base}/storage/v1/bucket`, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok) { console.error('버킷 만들기 실패', res.status, await res.text()); process.exit(1); }
  console.log(`bucket "${bucket}" created (public, 10MB, images only)`);
}
