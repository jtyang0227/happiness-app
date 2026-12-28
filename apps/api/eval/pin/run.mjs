// 핀에게 cases.jsonl을 물어보고 답을 그대로 적는다. 정답(gold.jsonl)은 읽지 않는다.
//   node eval/pin/run.mjs <결과 파일> [AI가 답한 뒤 쉬는 시간 ms] [이 묶음(set)만]
// 회원을 만들어 묻기 때문에 로컬 서버에만 붙는다.
import { readFileSync, writeFileSync } from 'node:fs';

const BASE = (process.env.API_BASE_URL ?? 'http://localhost:8090').replace(/\/$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error('로컬 서버에만 물어봅니다');
const [out, pause = '0', only] = process.argv.slice(2);
if (!out) throw new Error('결과 파일을 적어 주세요');

const rand = () => Math.floor(Math.random() * 250) + 1;
async function post(path, body, token) {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': `10.${rand()}.${rand()}.${rand()}`,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}

async function newMember() {
  const s = Math.random().toString(36).slice(2, 10);
  const email = `pin-${s}@test.com`;
  const password = 'Passw0rd!!';
  const su = await post('/api/auth/signup', { email, password, name: '테스터', profileName: `pin${s}`, termsAgreed: true, privacyAgreed: true });
  if (su.status !== 201) throw new Error(`가입 ${su.status}`);
  return (await post('/api/auth/login', { email, password })).body.data.accessToken;
}

const cases = readFileSync(new URL('cases.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => !only || c.set === only);
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜 — 상대 날짜 채점 기준
const rows = [];
let token;
for (const [i, c] of cases.entries()) {
  if (i % 10 === 0) token = await newMember(); // 회원당 AI 15번 제한에 걸려 규칙으로 떨어지지 않게
  const t0 = performance.now();
  const r = await post('/api/happy/chat', { text: c.text, screen: c.screen }, token);
  const ms = Math.round(performance.now() - t0);
  if (r.status !== 200) throw new Error(`${c.id} ${r.status} ${JSON.stringify(r.body)}`);
  rows.push({ id: c.id, today, ms, ...r.body });
  if (+pause && ms > 100) await new Promise((ok) => setTimeout(ok, +pause));
}
writeFileSync(out, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log(`${rows.length}문항 → ${out}`);
