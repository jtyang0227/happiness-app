// 마이그레이션 적용: db/migrations/*.sql 을 이름 순서대로, 아직 적용 안 된 것만 트랜잭션으로 실행한다.
import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { loadEnv, scriptEnv } from './env.mjs';

loadEnv();
const url = scriptEnv().dbUrl;
if (!url) { console.error('DATABASE_URL이 없습니다 (.env.local 확인)'); process.exit(1); }
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
const dir = path.resolve('db/migrations');
try {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name));
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    const body = fs.readFileSync(path.join(dir, file), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log('applied', file);
  }
  console.log('migrations up to date');
} finally {
  await sql.end();
}
