// 운영용 첫 관리자 만들기(샘플 데이터 없이). ARCHIVE_ADMIN_EMAIL / ARCHIVE_ADMIN_PASSWORD 를 쓴다.
// 사용: node --env-file=.env.production.local scripts/create-admin.mjs [--reset]
//   --reset : 이미 있는 계정의 비밀번호를 바꾸고 ADMIN·활성 상태로 되돌린다.
import postgres from 'postgres';
import bcrypt from 'bcryptjs';
import { loadEnv, scriptEnv } from './env.mjs';

loadEnv();
const url = scriptEnv().dbUrl;
const email = (process.env.ARCHIVE_ADMIN_EMAIL || '').trim().toLowerCase();
const pw = process.env.ARCHIVE_ADMIN_PASSWORD || '';
if (!url) { console.error('DATABASE_URL이 없습니다'); process.exit(1); }
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('ARCHIVE_ADMIN_EMAIL이 이메일 형식이 아닙니다'); process.exit(1); }
if (pw.length < 12 || pw === 'archive-local-1234') {
  console.error('ARCHIVE_ADMIN_PASSWORD는 12자 이상이고 예시 값이 아니어야 합니다');
  process.exit(1);
}

const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
try {
  const [u] = await sql`select id from profiles where email = ${email}`;
  if (!u) {
    await sql`insert into profiles (email, display_name, role, password_hash)
      values (${email}, 'Archive Admin', 'admin', ${await bcrypt.hash(pw, 12)})`;
    console.log('admin created:', email);
  } else if (process.argv.includes('--reset')) {
    await sql`update profiles set password_hash = ${await bcrypt.hash(pw, 12)}, role = 'admin', disabled = false where id = ${u.id}`;
    console.log('admin password reset:', email);
  } else {
    console.log('admin already exists (use --reset to change the password):', email);
  }
} finally {
  await sql.end();
}
