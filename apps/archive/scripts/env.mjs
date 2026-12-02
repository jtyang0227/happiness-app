// 스크립트용 .env.local / .env 로더 (Next가 아닌 node 스크립트에서 사용). 이미 있는 환경 변수는 덮어쓰지 않는다.
import fs from 'node:fs';
export function loadEnv() {
  for (const f of ['.env.local', '.env']) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}
