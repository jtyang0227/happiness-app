// 빌드 뒤 검사 — out/의 HTML에 실행되는 인라인 <script>가 있으면 실패한다.
// vercel.json·public/_headers의 CSP는 script-src 'self'라 인라인 스크립트를 막는다. Turbopack 빌드는 인라인 부트 스크립트를
// 넣으므로(그래서 build가 `next build --webpack`) 누가 이 플래그를 빼면 배포 전에 여기서 멈추게 한다 — 안 그러면 운영 화면이 하얗게 된다.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../out/', import.meta.url).pathname;
const htmlFiles = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.html')) htmlFiles.push(p);
  }
})(root);

const bad = [];
for (const file of htmlFiles) {
  for (const m of readFileSync(file, 'utf8').matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']application\/(ld\+)?json["']/i.test(attrs)) continue;
    bad.push(`${file.slice(root.length)}: <script${attrs}>`);
  }
}
if (bad.length) {
  console.error('인라인 <script>가 있어 CSP(script-src \'self\')에 막힙니다 — `next build --webpack`으로 빌드했는지 확인하세요:\n' + bad.join('\n'));
  process.exit(1);
}
console.log(`CSP 검사 통과 — HTML ${htmlFiles.length}개에 인라인 스크립트 없음`);
