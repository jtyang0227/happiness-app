// 어드민 첫 관리자 계정 만들기 — 새로 만든 어드민 스키마(admin)에는 로그인할 계정이 없다.
// 어드민 로그인은 admin 스키마 members 표에서 authority WM/SA + status ACTIVE + BCrypt 비밀번호를 본다.
//
// 사용(apps/api에서):
//   ADMIN_DATABASE_URL="postgresql://…/postgres?schema=admin" \
//   ADMIN_EMAIL=you@example.com ADMIN_NAME="운영자" ADMIN_PASSWORD='…' \
//   node scripts/create-admin-user.mjs            # 기본: 확인만(읽기 전용)
//   node scripts/create-admin-user.mjs --apply    # 실제로 한 행 추가(운영 DB 변경 — 승인 후에만)
// 같은 이메일이 이미 있으면 아무것도 바꾸지 않는다. 비밀번호는 셸 기록에 남지 않게 `read -s ADMIN_PASSWORD; export ADMIN_PASSWORD`로 넣는 것을 권장.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const apply = process.argv.includes('--apply');
const raw = process.env.ADMIN_DATABASE_URL ?? '';
const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const name = (process.env.ADMIN_NAME ?? '운영자').trim();
const password = process.env.ADMIN_PASSWORD ?? '';
const authority = process.env.ADMIN_AUTHORITY === 'SA' ? 'SA' : 'WM';

if (!raw || !email) {
  console.error('ADMIN_DATABASE_URL·ADMIN_EMAIL이 필요합니다.');
  process.exit(2);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('ADMIN_EMAIL 형식이 올바르지 않습니다.');
  process.exit(2);
}
if (apply && password.length < 8) {
  console.error('ADMIN_PASSWORD는 8자 이상이어야 합니다.');
  process.exit(2);
}

// Prisma식 ?schema= 는 pg가 모르므로 떼어 search_path로 쓴다
const url = new URL(raw);
const schema = url.searchParams.get('schema') ?? 'admin';
url.searchParams.delete('schema');
if (!/^[a-z_][a-z0-9_]*$/.test(schema)) {
  console.error(`스키마 이름이 이상합니다: ${schema}`);
  process.exit(2);
}

const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
try {
  const t = await client.query(`SELECT to_regclass($1) AS t`, [`${schema}.members`]);
  if (!t.rows[0].t) {
    console.error(`${schema}.members 표가 없습니다 — 먼저 prisma-baseline.sh admin check → apply → resolve.`);
    process.exit(1);
  }
  const existing = await client.query(`SELECT id, authority, status FROM "${schema}".members WHERE email = $1`, [email]);
  const admins = await client.query(`SELECT count(*)::int AS n FROM "${schema}".members WHERE authority IN ('WM','SA')`);
  console.log(`스키마 ${schema}: 관리자 ${admins.rows[0].n}명`);
  if (existing.rowCount > 0) {
    const r = existing.rows[0];
    console.log(`이미 있는 이메일입니다(id ${r.id}, ${r.authority}, ${r.status}) — 바꾸지 않습니다.`);
    process.exit(0);
  }
  if (!apply) {
    console.log(`추가할 계정: ${email} / ${name} / ${authority} — 실제로 추가하려면 --apply`);
    process.exit(0);
  }
  const hash = await bcrypt.hash(password, 10);
  const r = await client.query(
    `INSERT INTO "${schema}".members (authority, created_at, updated_at, email, is_verified, name, password, status, tel)
     VALUES ($1, now(), now(), $2, true, $3, $4, 'ACTIVE', '') RETURNING id`,
    [authority, email, name, hash],
  );
  console.log(`추가했습니다: id ${r.rows[0].id} (${email}, ${authority})`);
} finally {
  await client.end();
}
