// 빌드 뒤 검사 — 실행되는 인라인 <script>가 CSP에 막혀 운영 화면이 하얗게 되는 것을 배포 전에 멈춘다.
// ① 기존 화면(pages/) HTML: CSP가 script-src 'self'라 인라인 스크립트가 하나도 없어야 한다.
//    Turbopack 빌드는 인라인 부트 스크립트를 넣으므로 build는 `next build --webpack`이어야 한다.
// ② App Router 화면(app/): Next가 인라인 스크립트를 넣는다. 요청마다 nonce를 달려면 미리 만든 HTML이 없어야 한다
//    (app/layout.tsx의 connection()이 빠지면 정적 HTML이 생긴다). Next가 직접 만드는 오류 화면(_로 시작)은 예외.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = new URL('../.next/server/', import.meta.url).pathname;
const htmlIn = (dir) => existsSync(join(root, dir))
  ? readdirSync(join(root, dir), { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => join(dir, f))
  : [];

const pages = htmlIn('pages');
const bad = [];
for (const file of pages) {
  for (const [, attrs] of readFileSync(join(root, file), 'utf8').matchAll(/<script\b([^>]*)>/gi)) {
    if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']application\/(ld\+)?json["']/i.test(attrs)) continue;
    bad.push(`${file}: 인라인 <script${attrs}>`);
  }
}
for (const file of htmlIn('app')) if (!basename(file).startsWith('_')) bad.push(`${file}: 미리 만들어진 App Router 화면`);

if (!pages.length || bad.length) {
  console.error(`CSP 검사 실패\n${bad.join('\n') || '.next/server/pages에 HTML이 없습니다'}`);
  process.exit(1);
}
console.log(`CSP 검사 통과 — 기존 화면 HTML ${pages.length}개에 인라인 스크립트 없음`);
