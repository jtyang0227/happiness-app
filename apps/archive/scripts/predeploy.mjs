// Vercel 빌드 앞단: Production 배포일 때만 마이그레이션 → 버킷 준비 → (관리자가 없으면) 첫 관리자 코드 출력.
// Preview 배포는 운영 DB를 건드리지 않도록 건너뛴다. 모든 단계는 멱등.
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import postgres from 'postgres';
import { loadEnv, scriptEnv } from './env.mjs';

loadEnv();
if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
  console.log(`[predeploy] ${process.env.VERCEL_ENV} 배포 — DB·Storage 단계 건너뜀`);
  process.exit(0);
}
const env = scriptEnv();
if (!env.dbUrl) { console.error('[predeploy] DB 주소가 없습니다(DATABASE_URL 또는 Supabase 연동 POSTGRES_URL)'); process.exit(1); }

const run = (f) => {
  const r = spawnSync(process.execPath, [`scripts/${f}`], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run('migrate.mjs');
if (env.supabaseUrl && env.serverKey) run('setup-storage.mjs');
else console.warn('[predeploy] Supabase Storage 키가 없어 버킷 준비를 건너뜀(업로드 불가)');

// lib/session.ts setupCode()와 같은 규칙
const base = process.env.ARCHIVE_SESSION_SECRET || env.serverKey;
const sql = postgres(env.dbUrl, { prepare: false, max: 1, onnotice: () => {} });
try {
  const [r] = await sql`select count(*)::int as n from profiles where role = 'admin' and not disabled`;
  if (r.n === 0 && base) {
    const code = createHmac('sha256', base).update('happiness-archive-setup-code-v1').digest('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join('-');
    console.log(`[predeploy] 관리자가 없습니다. /admin/setup 에서 이 코드로 첫 관리자를 만드세요: ${code}`);
  }
} finally {
  await sql.end();
}
