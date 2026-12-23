import type { Change, ChangedFile } from '../lib/git.ts';
import type { Agent, ChangeIssue, ChangeReview, Verdict } from '../types.ts';

type Rule = readonly [when: RegExp, verdict: ChangeIssue['verdict'], reason: string];

/** 오류 수정 PR이 건드리면 안 되거나 사람이 꼭 봐야 하는 파일 */
const PATHS: readonly Rule[] = [
  [/(?:^|\/)\.env/, 'blocked', '환경 변수 파일이다'],
  [/^(?:\.github|infra)\/|(?:^|\/)(?:[\w.-]*Dockerfile|vercel\.json|render\.yaml|docker-compose\.yml)$/, 'blocked', '배포 설정이다. 오류 수정과 나눠 사람이 직접 바꾼다'],
  [/^(?:\.claude|\.agents|plugins|apps\/ops-agent)\/|^(?:\.mcp\.json|CLAUDE\.md|docs\/security-policy\.md)$/, 'blocked', '에이전트의 규칙이나 검사 자체다'],
  [/^apps\/api\/(?:prisma|db)\//, 'blocked', 'DB 구조 변경이다. 따로 올리고 승인을 받는다'],
  [/(?:^|\/)(?:Cargo\.toml|Cargo\.lock|package\.json|package-lock\.json)$/, 'review', '외부 패키지가 바뀐다'],
  [/^apps\/api-rs\/src\/(?:.*\/)?(?:auth|jwt|oauth|front|limits|client_ip|safe_url)\.rs$|^apps\/web\/(?:csp\.mjs|proxy\.ts)$|auth(?!or)[^/]*\.(?:tsx?|jsx?)$/i, 'review', '로그인·권한·보안 코드다'],
];

/** 더한 줄에서 찾는다. 찾은 글자는 결과에 싣지 않는다 */
const ADDED: readonly Rule[] = [
  [/\b(?:gh[opsu]_|github_pat_|sk-|sb_secret_)[\w-]{16,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|\beyJ[\w-]{10,}\.eyJ/, 'blocked', '비밀값처럼 보이는 글자가 있다'],
  [/\b(?:it|test|describe)\.(?:skip|only|todo)\b|\b(?:xit|xdescribe)\(|^\s*#\[ignore/, 'blocked', '시험을 건너뛰게 한다'],
  [/eslint-disable|@ts-(?:ignore|nocheck|expect-error)|#!?\[allow\(/, 'review', '검사를 끄는 표시가 있다'],
  [/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\(\(\)\s*=>\s*(?:\{\s*\}|undefined|null)\)/, 'review', '오류를 조용히 넘긴다'],
];

const TEST_FILE = /(?:\.(?:test|spec)\.[cm]?[jt]sx?|^apps\/api-rs\/tests\/.*\.rs)$/;
const TEST_CASE = /^\s*(?:(?:it|test)(?:\.each)?\(|#\[(?:tokio::)?test\b)/;
const CODE = /\.(?:rs|[cm]?[jt]sx?|css)$/;

const MAX_FILES = 10;
const MAX_LINES = 300;

/** 바뀐 곳에 맞는 검사. .claude/skills/verify와 같은 명령 */
const CHECKS: readonly (readonly [RegExp, string])[] = [
  [/^apps\/api-rs\//, 'cd apps/api-rs && cargo build --release && cargo test --release'],
  [/^apps\/api(?:-rs)?\//, 'cd apps/api && npm run typecheck && npm run test:contract'],
  [/^(?:apps\/web|packages)\//, 'cd apps/web && npm run typecheck && npm test && npm run build'],
  [/^(?:mobile|packages)\//, 'cd mobile && npm run typecheck && npx expo export --platform web'],
];

const testCases = (lines: readonly string[]): number => lines.filter((l) => TEST_CASE.test(l)).length;

function reviewFile(f: ChangedFile): ChangeIssue[] {
  const issues: ChangeIssue[] = PATHS.filter(([when]) => when.test(f.path)).map(([, verdict, reason]) => ({ verdict, reason, file: f.path, line: null }));
  for (const { line, text } of f.added) {
    for (const [when, verdict, reason] of ADDED) if (when.test(text)) issues.push({ verdict, reason, file: f.path, line });
  }
  if (testCases(f.removed) > testCases(f.added.map((a) => a.text))) issues.push({ verdict: 'blocked', reason: '있던 시험이 줄었다', file: f.path, line: null });
  return issues;
}

export function reviewChange({ branch, uncommitted, files }: Change): ChangeReview {
  const issues: ChangeIssue[] = [];
  const whole = (verdict: ChangeIssue['verdict'], reason: string): void => void issues.push({ verdict, reason, file: null, line: null });
  if (/^(?:master|main|HEAD)$/.test(branch)) whole('blocked', '작업 브랜치가 아니다');
  if (uncommitted) whole('blocked', `커밋하지 않은 파일이 ${uncommitted}개 있다. 검사한 내용과 달라진다`);
  if (!files.length) whole('blocked', '바뀐 것이 없다');

  issues.push(...files.flatMap(reviewFile));

  const lines = files.reduce((n, f) => n + f.added.length + f.removed.length, 0);
  if (files.length > MAX_FILES || lines > MAX_LINES) whole('review', `오류 하나를 고치는 변경치고 크다(파일 ${files.length}개, ${lines}줄)`);
  const tested = files.some((f) => f.status !== 'deleted' && ((TEST_FILE.test(f.path) && f.added.length) || testCases(f.added.map((a) => a.text))));
  if (!tested && files.some((f) => CODE.test(f.path))) whole('review', '같은 오류를 다시 잡을 시험이 없다');

  const verdict: Verdict = issues.some((i) => i.verdict === 'blocked') ? 'blocked' : issues.length ? 'review' : 'ok';
  return { branch, verdict, files: files.length, lines, issues, checks: CHECKS.filter(([when]) => files.some((f) => when.test(f.path))).map(([, command]) => command) };
}

/** 수정 PR을 올리기 전에 바뀐 내용을 본다. 코드를 고치거나 올리거나 합치지 않는다 */
export const changeReviewAgent: Agent<Change, ChangeReview> = {
  name: 'change-review',
  run(change, ctx) {
    const review = reviewChange(change);
    ctx.audit({ action: 'review-change', target: `${change.branch}, 파일 ${review.files}개`, outcome: review.verdict === 'blocked' ? 'refused' : 'ok' });
    return Promise.resolve(review);
  },
};
