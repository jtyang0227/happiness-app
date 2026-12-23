import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, open, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { changeReviewAgent } from './agents/change-review.ts';
import { migrationReviewAgent } from './agents/migration-review.ts';
import { readChange } from './lib/git.ts';
import { indexSource } from './lib/locate.ts';
import { defaultDependencies, orchestrate, type RunInput } from './orchestrator.ts';
import { hasProblem, renderChangeReview, renderIssue, renderMigrationReview, renderReport, summarize } from './report.ts';
import type { AuditEvent } from './types.ts';

const MAX_BYTES = 10 * 1024 * 1024;
const ROOT = resolve(import.meta.dirname, '../../..');
const REPORTS = resolve(import.meta.dirname, '../reports');

const MIGRATIONS = ['apps/api/prisma/migrations', 'apps/api/prisma/admin/migrations'];

const USAGE = `사용법:
  npm run analyze -- [--log 파일] [--health https://happiness-api-ts.onrender.com] [--cluster] [--issues]
  npm run review-migration -- [SQL 파일...]   파일을 안 적으면 저장소의 마이그레이션 전부
  npm run review-change [-- --base <브랜치>]    수정 PR을 올리기 전에 지금 브랜치를 검사`;

/** 큰 파일은 최근 로그가 있는 끝부분만 읽는다 */
async function readTail(path: string): Promise<string> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const start = Math.max(0, size - MAX_BYTES);
    const { buffer, bytesRead } = await file.read(Buffer.alloc(size - start), 0, size - start, start);
    const text = buffer.toString('utf8', 0, bytesRead);
    if (start === 0) return text;
    console.warn(`파일이 커서 마지막 ${MAX_BYTES / 1024 / 1024}MB만 읽었습니다`);
    return text.slice(text.indexOf('\n') + 1);
  } finally {
    await file.close();
  }
}

async function saveAudit(audit: readonly AuditEvent[]): Promise<void> {
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });
  await appendFile(join(REPORTS, 'audit.jsonl'), audit.map((a) => `${JSON.stringify(a)}\n`).join(''), { mode: 0o600 });
}

/** 끝 코드: 0 막을 것 없음(사람 확인이 필요한 문장은 화면에 나온다), 1 막음 */
async function reviewMigrations(paths: readonly string[]): Promise<number> {
  const all = await Promise.all(MIGRATIONS.map(async (dir) => (await readdir(join(ROOT, dir), { recursive: true })).filter((n) => n.endsWith('.sql')).sort().map((n) => join(ROOT, dir, n))));
  const targets = paths.length ? paths.map((p) => resolve(p)) : all.flat();
  const files = await Promise.all(targets.map(async (p) => ({ file: relative(ROOT, p), sql: await readFile(p, 'utf8') })));
  const audit: AuditEvent[] = [];
  const runId = randomUUID();
  const reviews = await migrationReviewAgent.run(files, { audit: (d) => audit.push({ at: new Date().toISOString(), runId, agent: migrationReviewAgent.name, ...d }) });
  await saveAudit(audit);
  console.log(renderMigrationReview(reviews));
  console.log('\n운영 DB에 넣는 것은 결과와 상관없이 사람이 승인한 뒤에 한다.');
  return reviews.some((r) => r.verdict === 'blocked') ? 1 : 0;
}

/** 끝 코드: 0 막을 것 없음, 1 막음 */
async function checkChange(base: string | undefined): Promise<number> {
  if (base !== undefined && !/^\w[\w./-]*$/.test(base)) throw new Error('--base에는 브랜치 이름이나 커밋만 쓸 수 있습니다');
  const audit: AuditEvent[] = [];
  const runId = randomUUID();
  const review = await changeReviewAgent.run(await readChange(ROOT, base), { audit: (d) => audit.push({ at: new Date().toISOString(), runId, agent: changeReviewAgent.name, ...d }) });
  await saveAudit(audit);
  console.log(renderChangeReview(review));
  console.log('\n합치기와 배포는 사람이 한다.');
  return review.verdict === 'blocked' ? 1 : 0;
}

/** 끝 코드: 0 문제 없음, 1 긴급·높음 문제나 장애, 2 점검을 끝내지 못함 */
async function main(): Promise<number> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { log: { type: 'string' }, health: { type: 'string' }, cluster: { type: 'boolean' }, issues: { type: 'boolean' }, base: { type: 'string' } } });
  if (positionals[0] === 'migration') return reviewMigrations(positionals.slice(1));
  if (positionals[0] === 'change' && positionals.length === 1) return checkChange(values.base);
  if (positionals.length || (!values.log && !values.health && !values.cluster)) {
    console.error(USAGE);
    return 2;
  }
  const input: RunInput = {};
  if (values.log) input.logText = await readTail(values.log);
  if (values.health) input.healthUrl = values.health;
  if (values.cluster) input.cluster = true;

  const { report, audit } = await orchestrate(input, defaultDependencies(() => indexSource(ROOT)));
  await saveAudit(audit);
  const path = join(REPORTS, `${report.createdAt.replace(/[:.]/g, '-')}.md`);
  await writeFile(path, renderReport(report), { mode: 0o600 });

  // 저장소가 공개라 Actions 기록도 공개된다. 화면에는 개수만 쓰고 로그 내용은 쓰지 않는다
  console.log(summarize(report));
  console.log(`보고서: ${path}`);
  if (values.issues) {
    for (const f of report.findings.filter((x) => x.severity === 'critical' || x.severity === 'high')) {
      const draft = join(REPORTS, `issue-${f.id}.md`);
      await writeFile(draft, renderIssue(f), { mode: 0o600 });
      console.log(`이슈 초안: ${draft}`);
    }
  }
  if (report.failures.length) return 2;
  return hasProblem(report) ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 2;
}
