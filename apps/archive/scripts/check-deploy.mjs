// 배포 점검(읽기 전용): 환경 변수 → DB 연결·마이그레이션·RLS·관리자 → Storage 버킷 → (선택) 사이트 응답.
// 사용: node --env-file=.env.production.local scripts/check-deploy.mjs [--url https://archive.example.com]
// 비밀값은 출력하지 않는다. 하나라도 FAIL이면 종료 코드 1.
import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { loadEnv } from './env.mjs';

loadEnv();
let failed = 0;
const ok = (m) => console.log('  PASS', m);
const bad = (m) => { failed++; console.log('  FAIL', m); };
const warn = (m) => console.log('  WARN', m);
const e = process.env;

console.log('1) 환경 변수');
for (const k of ['DATABASE_URL', 'ARCHIVE_SESSION_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SITE_URL']) {
  e[k] ? ok(`${k} 있음`) : bad(`${k} 없음`);
}
const secret = e.ARCHIVE_SESSION_SECRET || '';
if (secret && (secret.length < 32 || secret.startsWith('local-dev-'))) bad('ARCHIVE_SESSION_SECRET이 짧거나 예시 값');
if (e.NEXT_PUBLIC_SITE_URL && !e.NEXT_PUBLIC_SITE_URL.startsWith('https://')) warn('NEXT_PUBLIC_SITE_URL이 https가 아님');
if (e.DATABASE_URL && /localhost|127\.0\.0\.1/.test(e.DATABASE_URL)) warn('DATABASE_URL이 로컬 DB를 가리킴');
if (e.DATABASE_URL && e.DATABASE_URL.includes('pooler.supabase.com') && !e.DATABASE_URL.includes(':6543')) {
  warn('Vercel에는 Transaction pooler(포트 6543) 주소를 권장');
}

if (e.DATABASE_URL) {
  console.log('2) 데이터베이스');
  const sql = postgres(e.DATABASE_URL, { prepare: false, max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    await sql`select 1`;
    ok('연결');
    const files = fs.readdirSync(path.resolve('db/migrations')).filter((f) => f.endsWith('.sql')).sort();
    const done = new Set((await sql`select name from schema_migrations`.catch(() => [])).map((r) => r.name));
    const missing = files.filter((f) => !done.has(f));
    missing.length ? bad(`마이그레이션 미적용: ${missing.join(', ')} → npm run db:migrate`) : ok(`마이그레이션 ${files.length}개 적용됨`);
    const noRls = await sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`;
    noRls.length ? bad(`RLS 꺼진 표: ${noRls.map((r) => r.relname).join(', ')}`) : ok('public 표 전부 RLS 켜짐');
    const [anon] = await sql`select 1 from pg_roles where rolname = 'anon'`;
    if (anon) {
      const grants = await sql`select distinct table_name from information_schema.role_table_grants
        where table_schema = 'public' and grantee in ('anon', 'authenticated')`;
      grants.length ? bad(`anon/authenticated 권한이 남은 표: ${grants.map((r) => r.table_name).join(', ')}`) : ok('anon/authenticated 표 권한 없음');
    } else {
      warn('anon 역할 없음(Supabase가 아닌 DB)');
    }
    const [admin] = await sql`select count(*)::int as n from profiles where role = 'admin' and not disabled`.catch(() => [{ n: 0 }]);
    admin.n > 0 ? ok(`활성 관리자 ${admin.n}명`) : bad('관리자 없음 → scripts/create-admin.mjs');
    const [sample] = await sql`select count(*)::int as n from archives where is_sample`.catch(() => [{ n: 0 }]);
    if (sample.n > 0) warn(`샘플 자료 ${sample.n}건이 있음(공개 전에 지우려면 관리자 화면 또는 시드 정리)`);
  } catch (err) {
    bad(`DB 오류: ${err.message}`);
  } finally {
    await sql.end();
  }
}

if (e.SUPABASE_URL && e.SUPABASE_SERVICE_ROLE_KEY) {
  console.log('3) Storage');
  const bucket = e.SUPABASE_STORAGE_BUCKET || 'archive-media';
  const key = e.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const res = await fetch(`${e.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/bucket/${bucket}`, {
      headers: { Authorization: `Bearer ${key}`, apikey: key },
    });
    if (!res.ok) bad(`버킷 "${bucket}" 없음(${res.status}) → scripts/setup-storage.mjs`);
    else {
      const b = await res.json();
      b.public ? ok(`버킷 "${bucket}" 공개 읽기`) : bad(`버킷 "${bucket}"이 비공개 → scripts/setup-storage.mjs`);
    }
  } catch (err) {
    bad(`Storage 오류: ${err.message}`);
  }
}

const i = process.argv.indexOf('--url');
if (i > 0 && process.argv[i + 1]) {
  console.log('4) 사이트');
  const site = process.argv[i + 1].replace(/\/$/, '');
  for (const [p, want] of [['/', 200], ['/archive', 200], ['/admin/login', 200], ['/admin', 307]]) {
    try {
      const res = await fetch(site + p, { redirect: 'manual' });
      res.status === want ? ok(`${p} ${res.status}`) : bad(`${p} ${res.status} (기대 ${want})`);
      if (p === '/') {
        res.headers.get('x-frame-options') === 'DENY' ? ok('보안 헤더') : bad('보안 헤더 없음');
        res.headers.get('x-powered-by') ? bad('X-Powered-By 노출') : ok('X-Powered-By 숨김');
      }
    } catch (err) {
      bad(`${p} 요청 실패: ${err.message}`);
    }
  }
}

console.log(failed ? `\n${failed}개 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
