import { appendFile, mkdir, open, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { indexSource } from './lib/locate.ts';
import { defaultDependencies, orchestrate, type RunInput } from './orchestrator.ts';
import { hasProblem, renderReport, summarize } from './report.ts';

const MAX_BYTES = 10 * 1024 * 1024;
const ROOT = resolve(import.meta.dirname, '../../..');
const REPORTS = resolve(import.meta.dirname, '../reports');

const USAGE = '사용법: npm run analyze -- [--log 파일] [--health https://happiness-api-ts.onrender.com]';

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

/** 끝 코드: 0 문제 없음, 1 긴급·높음 문제나 장애, 2 점검을 끝내지 못함 */
async function main(): Promise<number> {
  const { values } = parseArgs({ options: { log: { type: 'string' }, health: { type: 'string' } } });
  if (!values.log && !values.health) {
    console.error(USAGE);
    return 2;
  }
  const input: RunInput = {};
  if (values.log) input.logText = await readTail(values.log);
  if (values.health) input.healthUrl = values.health;

  const { report, audit } = await orchestrate(input, defaultDependencies(() => indexSource(ROOT)));
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });
  const path = join(REPORTS, `${report.createdAt.replace(/[:.]/g, '-')}.md`);
  await writeFile(path, renderReport(report), { mode: 0o600 });
  await appendFile(join(REPORTS, 'audit.jsonl'), audit.map((a) => `${JSON.stringify(a)}\n`).join(''), { mode: 0o600 });

  // 저장소가 공개라 Actions 기록도 공개된다. 화면에는 개수만 쓰고 로그 내용은 쓰지 않는다
  console.log(summarize(report));
  console.log(`보고서: ${path}`);
  if (report.failures.length) return 2;
  return hasProblem(report) ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 2;
}
