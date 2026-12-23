#!/usr/bin/env node
// 웹 점검 — 배포된 주소가 정말 화면을 띄울 수 있는지 본다. 사용: node web-smoke.mjs <주소> [기대 커밋]
// 끝 코드: 0 통과 · 1 고장(되돌릴 이유가 됨) · 2 판단 못 함(접속 차단·시간 초과, 되돌리지 않음)
const base = process.argv[2]?.replace(/\/$/, '');
const want = process.argv[3]?.slice(0, 7);
if (!base) { console.error('사용: node web-smoke.mjs <주소> [기대 커밋]'); process.exit(2); }

class Unknown extends Error {}

async function get(path) {
  let res;
  try {
    res = await fetch(base + path, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'happiness-web-smoke' } });
  } catch (e) { throw new Unknown(`${path} 접속 실패: ${e.message}`); }
  // 봇 차단·속도 제한은 앱 고장이 아니다
  if ([401, 403, 429].includes(res.status)) throw new Unknown(`${path} ${res.status} — 접속이 막혀 확인할 수 없음`);
  return { status: res.status, headers: res.headers, body: await res.text() };
}
function must(ok, message) { if (!ok) throw new Error(message); }

const checks = {
  '기존 화면(/, /explore)': async () => {
    for (const path of ['/', '/explore', '/portfolio/smoke/slideshow']) {
      const r = await get(path);
      must(r.status === 200 && r.body.includes('id="__next"'), `${path} ${r.status} — 앱 틀이 없음`);
    }
  },
  '스크립트 파일': async () => {
    const { body } = await get('/');
    const files = [...body.matchAll(/<script[^>]+src="(\/_next\/[^"]+)"/g)].map((m) => m[1]);
    must(files.length > 0, '첫 화면에 스크립트가 없음');
    for (const f of files) {
      const r = await get(f);
      must(r.status === 200 && /javascript/.test(r.headers.get('content-type') ?? ''), `${f} ${r.status}`);
    }
  },
  '새 화면(/privacy, /exhibit)': async () => {
    for (const [path, text] of [['/privacy', '개인정보처리방침'], ['/exhibit/smoke', '전시 모드']]) {
      const r = await get(path);
      must(r.status === 200 && r.body.includes(text), `${path} ${r.status}`);
      const nonce = /'nonce-([^']+)'/.exec(r.headers.get('content-security-policy') ?? '')?.[1];
      must(nonce && r.body.includes(`nonce="${nonce}"`), `${path} CSP nonce가 스크립트와 맞지 않아 화면이 멈춤`);
    }
  },
  'BFF': async () => {
    const r = await get('/api/bff/health');
    must(r.status === 200 && JSON.parse(r.body).status === 'UP', `/api/bff/health ${r.status}`);
    must((await get('/api/no-such-path')).status === 404, '없는 API가 404가 아님');
  },
};

if (want) {
  // 배포 성공 신호보다 도메인 전환이 조금 늦을 수 있어 2분까지 기다린다
  let live;
  for (let i = 0; i < 12 && live !== want; i += 1) {
    if (i) await new Promise((r) => setTimeout(r, 10000));
    try { live = JSON.parse((await get('/api/bff/health')).body).commit; } catch { live = undefined; }
  }
  console.log(live === want ? `운영 커밋 ${want} 확인` : `운영 커밋이 ${want}가 아님(${live ?? '알 수 없음'}) — 화면 점검은 계속`);
}

let failed = [];
let unknown = [];
for (let attempt = 1; attempt <= 3; attempt += 1) {
  failed = []; unknown = [];
  for (const [name, run] of Object.entries(checks)) {
    try { await run(); console.log(`✓ ${name}`); } catch (e) {
      (e instanceof Unknown ? unknown : failed).push(name);
      console.log(`✗ ${name}: ${e.message}`);
    }
  }
  if (!failed.length && !unknown.length) { console.log('웹 점검 통과'); process.exit(0); }
  if (attempt < 3) await new Promise((r) => setTimeout(r, 15000));
}
console.error(`웹 점검 실패(3번) — 고장: ${failed.join(', ') || '없음'} / 확인 못 함: ${unknown.join(', ') || '없음'}`);
process.exit(failed.length ? 1 : 2);
