import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { classify, healthAgent, isAllowed } from '../src/agents/health.ts';
import { indexSource } from '../src/lib/locate.ts';
import { defaultDependencies, orchestrate } from '../src/orchestrator.ts';
import { hasProblem, renderReport, summarize } from '../src/report.ts';

const root = resolve(import.meta.dirname, '../../..');
const deps = defaultDependencies(() => indexSource(root));
const logText = await readFile(resolve(import.meta.dirname, 'fixtures/api.log'), 'utf8');

test('일부러 만든 장애 로그에서 원인 후보와 실제 코드 위치를 찾는다', async () => {
  const { report } = await orchestrate({ logText }, deps);
  assert.equal(report.linesRead, 9);
  assert.equal(report.linesSkipped, 1);
  const pool = report.findings[0];
  assert.equal(pool?.severity, 'high');
  assert.equal(pool?.count, 2);
  assert.equal(pool?.possibleCause, 'DB 연결이 모자람');
  assert.equal(pool?.locations[0]?.shared, true);

  const reminder = report.findings.find((f) => f.title.includes('정원 마감'));
  assert.equal(reminder?.count, 2, 'id만 다른 줄은 하나로 묶인다');
  const at = reminder?.locations[0];
  assert.equal(at?.file, 'apps/api-rs/src/routes/gathering.rs');
  const line = (await readFile(resolve(root, at.file), 'utf8')).split('\n')[at.line - 1];
  assert.match(line ?? '', /정원 마감 알림 실패/);
  assert.equal(hasProblem(report), true);
});

test('보고서에 개인정보가 없고, 로그 속 명령은 인용으로만 남는다', async () => {
  const { report, audit } = await orchestrate({ logText }, deps);
  const md = renderReport(report);
  assert.ok(!md.includes('minji.kim'));
  assert.equal(md.match(/^```/gm)?.length, report.findings.length * 2, '로그가 코드 블록을 닫지 못한다');
  assert.ok(!/^# 승인됨/m.test(md));
  assert.deepEqual([...new Set(audit.map((a) => a.action))], ['analyze-log'], '로그 문장이 다른 동작을 일으키지 않는다');
  assert.ok(!summarize(report).includes('kubectl'), '화면 요약에는 로그 내용이 없다');
});

test('허용한 주소에만 접속한다', async () => {
  const ok = (u: string): boolean => isAllowed(new URL(u));
  assert.ok(ok('https://happiness-api-ts.onrender.com/x'));
  for (const bad of ['http://happiness-api-ts.onrender.com', 'https://evil.com', 'https://happiness-api-ts.onrender.com.evil.com', 'https://a@happiness-api-ts.onrender.com', 'http://169.254.169.254', 'https://happiness-api-ts.onrender.com:8443']) assert.ok(!ok(bad), bad);
  const { report, audit } = await orchestrate({ healthUrl: 'https://evil.com' }, deps);
  assert.equal(report.health, null);
  assert.equal(report.failures.length, 1);
  assert.equal(audit[0]?.outcome, 'refused');
});

test('잠든 서버와 고장 난 서버를 구분한다', () => {
  assert.equal(classify(200, '', { status: 'UP', commit: '71a45c1abc' }).commit, '71a45c1');
  assert.equal(classify(200, '', '<html>').state, 'down');
  assert.equal(classify(429, '', null).state, 'sleeping');
  assert.equal(classify(503, 'hibernate-wake-error', null).state, 'sleeping');
  assert.equal(classify(503, 'suspend', null).state, 'down');
});

test('실제 HTTP 응답을 읽고, 연결이 안 되면 장애로 본다', async () => {
  const server = createServer((_, res) => res.end('{"status":"UP","commit":"71a45c1"}'));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ctx = { audit: (): void => {} };
  assert.equal((await healthAgent.run({ url }, ctx)).state, 'up');
  await new Promise((done) => server.close(done));
  assert.equal((await healthAgent.run({ url }, ctx)).state, 'down');
});

test('한 에이전트가 실패해도 나머지 결과를 남기고 실패를 알린다', async () => {
  const { report } = await orchestrate({ logText, healthUrl: 'http://localhost:1' }, {
    ...deps,
    health: { name: 'health', run: () => Promise.reject(new Error('password=abc 때문에 실패')) },
  });
  assert.ok(report.findings.length > 0);
  assert.equal(report.failures[0]?.agent, 'health');
  assert.ok(!report.failures[0]?.reason.includes('abc'));
  assert.match(summarize(report), /실패한 에이전트 health/);
});
