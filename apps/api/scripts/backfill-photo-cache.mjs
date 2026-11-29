// 기존 사진 일괄 처리 — ① 썸네일 없는 사진에 썸네일(긴 변 512px JPEG)을 만들어 thumbnail_url을 채우고
// ② 우리 버킷 사진 파일을 같은 키로 다시 올려 Cache-Control을 1년 immutable로 바꾼다
//    (Supabase는 메타데이터만 바꾸는 API가 없어, 받았다가 다시 올린다 → 파일 크기만큼 송신량을 쓴다).
//
// 사용(apps/api에서, .env의 DATABASE_URL·SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY 사용):
//   node scripts/backfill-photo-cache.mjs                  # 기본: 대상 개수만 센다(읽기 전용)
//   node scripts/backfill-photo-cache.mjs --apply --limit 50   # 실제 처리(운영 Storage·DB 변경 — 승인 후에만)
//   옵션: --thumbs-only(②를 건너뜀) / --headers-only(①을 건너뜀)
// 여러 번 돌려도 안전하다: 썸네일이 생긴 사진은 ① 대상에서 빠지고, ②는 같은 내용을 같은 키로 다시 올릴 뿐이다.
// 우리 버킷 주소가 아닌 사진(예전 로컬 경로·외부 URL)은 건너뛴다.
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import sharp from 'sharp';

const CACHE_CONTROL = 'public, max-age=31536000, immutable'; // src/storage/storage.service.ts와 같은 값
const THUMB_EDGE = 512;
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const limitArg = args.indexOf('--limit');
const limit = limitArg >= 0 ? Math.max(1, Number(args[limitArg + 1]) || 0) : null;
const doThumbs = !args.includes('--headers-only');
const doHeaders = !args.includes('--thumbs-only');

const SUPABASE_URL = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const BUCKET = process.env.SUPABASE_BUCKET ?? 'images';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
if (!process.env.DATABASE_URL || !SUPABASE_URL) {
  console.error('DATABASE_URL·SUPABASE_URL이 필요합니다(apps/api/.env).');
  process.exit(1);
}
const PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
const keyOf = (url) => (typeof url === 'string' && url.startsWith(PREFIX) && !url.includes('..') ? url.slice(PREFIX.length) : null);
/** 멀티파트 업로드로 만든 사진(`…_1024.ext`)의 다른 크기 변형 키 */
const variantKeys = (key) => (key && key.includes('_1024.') ? [512, 256, 128].map((s) => key.replace('_1024.', `_${s}.`)) : []);

async function download(key) {
  const r = await fetch(PREFIX + key.split('/').map(encodeURIComponent).join('/'));
  if (!r.ok) throw new Error(`받기 실패 ${r.status}: ${key}`);
  return { bytes: Buffer.from(await r.arrayBuffer()), contentType: r.headers.get('content-type') ?? 'application/octet-stream', cacheControl: r.headers.get('cache-control') };
}

async function upload(key, bytes, contentType) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}/${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': contentType, 'x-upsert': 'true', 'Cache-Control': CACHE_CONTROL },
    body: new Uint8Array(bytes),
  });
  if (!r.ok) throw new Error(`올리기 실패 ${r.status}: ${key} ${await r.text()}`);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const { rows } = await db.query('SELECT id, image_url, thumbnail_url FROM photos ORDER BY id');
  const own = rows.filter((p) => keyOf(p.image_url));
  const needThumb = own.filter((p) => !p.thumbnail_url);
  const headerKeys = [...new Set(own.flatMap((p) => [keyOf(p.image_url), keyOf(p.thumbnail_url), ...variantKeys(keyOf(p.image_url))]).filter(Boolean))];
  console.log(`사진 ${rows.length}장 — 우리 버킷 ${own.length}장, 썸네일 없음 ${needThumb.length}장, 캐시 헤더 대상 파일 ${headerKeys.length}개`);
  if (!apply) {
    console.log('읽기 전용으로 끝냅니다. 처리하려면 --apply (운영 Storage·DB 변경).');
    process.exit(0);
  }

  let thumbs = 0; let headers = 0; let failed = 0;
  const done = new Set();
  if (doThumbs) {
    for (const p of limit ? needThumb.slice(0, limit) : needThumb) {
      try {
        const key = keyOf(p.image_url);
        const src = await download(key);
        const thumb = await sharp(src.bytes).rotate().resize(THUMB_EDGE, THUMB_EDGE, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
        const thumbKey = `photos/${randomUUID()}.jpg`;
        await upload(thumbKey, thumb, 'image/jpeg');
        // 동시에 다른 경로로 썸네일이 생겼으면 덮지 않는다
        await db.query('UPDATE photos SET thumbnail_url = $1 WHERE id = $2 AND thumbnail_url IS NULL', [PREFIX + thumbKey, p.id]);
        done.add(thumbKey);
        if (doHeaders && src.cacheControl !== CACHE_CONTROL) { await upload(key, src.bytes, src.contentType); headers++; }
        done.add(key);
        thumbs++;
        console.log(`썸네일 ${p.id} (${src.bytes.length} → ${thumb.length} bytes)`);
      } catch (e) {
        failed++;
        console.warn(`실패 ${p.id}: ${e.message}`);
      }
    }
  }
  if (doHeaders) {
    const rest = headerKeys.filter((k) => !done.has(k));
    for (const key of limit ? rest.slice(0, limit) : rest) {
      try {
        const src = await download(key);
        if (src.cacheControl === CACHE_CONTROL) continue; // 이미 바뀐 파일은 다시 올리지 않는다(송신량 절약)
        await upload(key, src.bytes, src.contentType);
        headers++;
      } catch (e) {
        if (!/받기 실패 404/.test(e.message)) failed++; // 변형이 없는 사진의 파생 키는 404가 정상
        if (!/받기 실패 404/.test(e.message)) console.warn(`실패 ${key}: ${e.message}`);
      }
    }
  }
  console.log(`끝 — 썸네일 ${thumbs}장, 캐시 헤더 ${headers}개, 실패 ${failed}건`);
  if (failed) process.exitCode = 1;
} finally {
  await db.end();
}
