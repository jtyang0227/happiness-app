import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { CodeLocation } from '../types.ts';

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
    // target: "BatchService" 는 내용이 아니므로 건너뛴다
    const body = code.slice(call.index + call[0].length, call.index + 600).replace(/^\s*target:\s*"[^"]*",/, (s) => ' '.repeat(s.length));
    LITERAL.lastIndex = 0;
    const literal = LITERAL.exec(body)?.[1];
    if (!literal) continue;
    const parts = literal.split(/\{[^}]*\}/).map((p) => p.trim()).filter((p) => p.length >= 2);
    if (parts.join('').length < 6) continue;
    sites.push({ file, line: code.slice(0, call.index).split('\n').length, parts });
  }
  return sites;
}

/** 저장소의 Rust 소스를 읽어 색인을 만든다. 읽기만 한다 */
export async function indexSource(repoRoot: string): Promise<LogSite[]> {
  const base = join(repoRoot, 'apps/api-rs/src');
  const names = await readdir(base, { recursive: true });
  const files = names.filter((n) => n.endsWith('.rs')).sort();
  const sites = await Promise.all(files.map(async (n) => {
    const path = join(base, n);
    return findLogSites(relative(repoRoot, path).split(sep).join('/'), await readFile(path, 'utf8'));
  }));
  return sites.flat();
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

export function locate(message: string, sites: readonly LogSite[]): CodeLocation[] {
  const hits = sites.filter((s) => matches(s, message));
  // 고정 글자가 가장 많이 맞은 곳만 남긴다
  const best = Math.max(0, ...hits.map((s) => s.parts.join('').length));
  return hits
    .filter((s) => s.parts.join('').length === best)
    .slice(0, 3)
    .map(({ file, line }) => ({ file, line, shared: file === 'apps/api-rs/src/error.rs' }));
}
