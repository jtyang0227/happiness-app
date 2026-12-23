import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface ChangedFile {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  added: { line: number; text: string }[];
  removed: string[];
}
export interface Change {
  branch: string;
  /** 커밋하지 않은 파일 수. 0이 아니면 검사한 내용과 실제가 다르다 */
  uncommitted: number;
  files: ChangedFile[];
}

const STATUS: Record<string, ChangedFile['status']> = { A: 'added', D: 'deleted' };

/** `--unified=0`으로 뽑은 한 파일의 diff를 읽는다 */
export function parseDiff(diff: string): Pick<ChangedFile, 'added' | 'removed'> {
  const added: ChangedFile['added'] = [];
  const removed: string[] = [];
  let line = 0;
  let inHunk = false;
  for (const text of diff.split('\n')) {
    const hunk = /^@@ -\S+ \+(\d+)/.exec(text);
    if (hunk) {
      line = Number(hunk[1]);
      inHunk = true;
    } else if (inHunk && text.startsWith('+')) added.push({ line: line++, text: text.slice(1) });
    else if (inHunk && text.startsWith('-')) removed.push(text.slice(1));
  }
  return { added, removed };
}

/** 지금 브랜치가 base에서 갈라진 뒤 바꾼 것을 읽는다. 읽는 명령만 있고 push·merge는 없다 */
export async function readChange(root: string, base = 'origin/master'): Promise<Change> {
  const git = async (...args: string[]): Promise<string> => (await run('git', ['-C', root, '--literal-pathspecs', ...args], { maxBuffer: 50 * 1024 * 1024 })).stdout;
  const from = (await git('merge-base', base, 'HEAD')).trim();
  const list = (await git('diff', '--name-status', '--no-renames', '-z', from, 'HEAD')).split('\0');
  const files: ChangedFile[] = [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    const path = list[i + 1] ?? '';
    files.push({ path, status: STATUS[list[i] ?? ''] ?? 'modified', ...parseDiff(await git('diff', '--unified=0', '--no-color', '--no-renames', '--no-ext-diff', '--no-textconv', from, 'HEAD', '--', path)) });
  }
  return {
    branch: (await git('rev-parse', '--abbrev-ref', 'HEAD')).trim(),
    uncommitted: (await git('status', '--porcelain')).split('\n').filter(Boolean).length,
    files,
  };
}
