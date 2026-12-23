import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { CodeLocation, LogEntry } from '../types.ts';

/** 로그를 남기는 코드 한 곳. parts는 `{e}` 같은 자리를 뺀 고정 글자들 */
export interface LogSite {
  file: string;
  line: number;
  parts: string[];
}

const CALL = /tracing::(?:error|warn)!\s*\(/g;
const LITERAL = /"((?:[^"\\]|\\.)*)"/g;

/** 한 파일에서 로그 호출과 그 고정 글자를 뽑는다 */
export function findLogSites(file: string, code: string): LogSite[] {
  const sites: LogSite[] = [];
  for (const call of code.matchAll(CALL)) {
    // target: "BatchService" 와 at = %format_args!(…) 는 내용이 아니므로 건너뛴다
    const body = code.slice(call.index + call[0].length, call.index + 600).replace(/^\s*(?:target:\s*"[^"]*",|at = %format_args!\(.*\),(?= "))/, (s) => ' '.repeat(s.length));
    LITERAL.lastIndex = 0;
    const literal = LITERAL.exec(body)?.[1];
    if (!literal) continue;
    const parts = literal.split(/\{[^}]*\}/).map((p) => p.trim()).filter((p) => p.length >= 2);
    if (parts.join('').length < 6) continue;
    sites.push({ file, line: code.slice(0, call.index).split('\n').length, parts });
  }
  return sites;
}

/** 저장소 소스에서 미리 뽑아 둔 것 */
export interface SourceIndex {
  sites: LogSite[];
  /** `GET /api/photos/{id}` → 그 요청을 처리하는 함수 */
  handlers: Map<string, CodeLocation>;
  /** `파일:줄` → 그 줄이 든 함수 이름 */
  functionAt(file: string, line: number): string | null;
}

const ROUTE = /\.route\(\s*"([^"]+)",\s*(.*)$/gm;
const METHOD = /\b(get|post|put|patch|delete)\((\w+)\)/g;

/** `.route("/x", get(list).post(create))`의 함수가 같은 파일 어디에 있는지 찾는다 */
export function findHandlers(file: string, code: string): [string, CodeLocation][] {
  const out: [string, CodeLocation][] = [];
  const lines = code.split('\n');
  for (const [, path = '', methods = ''] of code.matchAll(ROUTE)) {
    for (const [, method = '', name = ''] of methods.matchAll(METHOD)) {
      const at = lines.findIndex((l) => new RegExp(`^(?:pub(?:\\(\\w+\\))? )?async fn ${name}\\b`).test(l));
      if (at >= 0) out.push([`${method.toUpperCase()} ${path}`, { file, line: at + 1, role: 'handler' }]);
    }
  }
  return out;
}

export function buildIndex(files: ReadonlyMap<string, string>): SourceIndex {
  return {
    sites: [...files].flatMap(([file, code]) => findLogSites(file, code)),
    handlers: new Map([...files].flatMap(([file, code]) => findHandlers(file, code))),
    functionAt(file, line) {
      const lines = files.get(file)?.split('\n').slice(0, line) ?? [];
      return lines.reverse().map((l) => /^\s*(?:pub(?:\(\w+\))? )?(?:async )?fn (\w+)/.exec(l)?.[1]).find((n) => n !== undefined) ?? null;
    },
  };
}

/** 저장소의 Rust 소스를 읽어 색인을 만든다. 읽기만 한다 */
export async function indexSource(repoRoot: string): Promise<SourceIndex> {
  const base = join(repoRoot, 'apps/api-rs/src');
  const names = (await readdir(base, { recursive: true })).filter((n) => n.endsWith('.rs')).sort();
  return buildIndex(new Map(await Promise.all(names.map(async (n): Promise<[string, string]> => {
    const path = join(base, n);
    return [relative(repoRoot, path).split(sep).join('/'), await readFile(path, 'utf8')];
  }))));
}

function matches(site: LogSite, message: string): boolean {
  let from = 0;
  for (const part of site.parts) {
    const at = message.indexOf(part, from);
    if (at < 0) return false;
    from = at + part.length;
  }
  return true;
}

/** API가 줄 번호를 찍은 오류는 그 줄과 요청을 처리한 함수를, 아니면 로그 문장이 같은 코드를 돌려준다 */
export function locate(entry: LogEntry, index: SourceIndex): CodeLocation[] {
  if (entry.code) {
    const [name = '', line = ''] = entry.code.split(':');
    const file = `apps/api-rs/${name}`;
    const fn = index.functionAt(file, Number(line));
    // DB 오류 대부분은 파일마다 있는 sql_err를 거친다. 그 줄은 원인이 아니라서 처리 함수를 먼저 보인다
    const error: CodeLocation = { file, line: Number(line), role: fn === 'sql_err' ? 'shared' : 'error' };
    const handler = entry.route ? index.handlers.get(entry.route) : undefined;
    if (!handler) return [error];
    return error.role === 'shared' ? [handler, error] : [error, handler];
  }
  return locateByText(entry.message, index.sites);
}

export function locateByText(message: string, sites: readonly LogSite[]): CodeLocation[] {
  const hits = sites.filter((s) => matches(s, message));
  // 고정 글자가 가장 많이 맞은 곳만 남긴다
  const best = Math.max(0, ...hits.map((s) => s.parts.join('').length));
  return hits
    .filter((s) => s.parts.join('').length === best)
    .slice(0, 3)
    .map(({ file, line }) => ({ file, line, role: file === 'apps/api-rs/src/error.rs' ? 'shared' : 'log' }));
}
