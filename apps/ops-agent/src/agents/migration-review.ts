import { splitSql } from '../lib/sql.ts';
import type { Agent, MigrationReview, SqlIssue, Verdict } from '../types.ts';

export interface MigrationFile {
  file: string;
  sql: string;
}

interface Rule {
  when: RegExp;
  verdict: SqlIssue['verdict'];
  reason: string;
}

/** 한 문장에 맞는 규칙을 모두 알린다 */
const RULES: readonly Rule[] = [
  { when: /^DROP (?:TABLE|SCHEMA|DATABASE|MATERIALIZED VIEW|OWNED)\b/i, verdict: 'blocked', reason: '표나 스키마를 지운다. 데이터가 사라진다' },
  { when: /^ALTER TABLE .*\bDROP (?:COLUMN\b|(?!CONSTRAINT\b|DEFAULT\b|NOT\b|EXPRESSION\b|IDENTITY\b))/i, verdict: 'blocked', reason: '칸을 지운다. 데이터가 사라진다' },
  { when: /^TRUNCATE\b/i, verdict: 'blocked', reason: '표를 비운다' },
  { when: /\bDELETE FROM\b(?!.*\bWHERE\b)/i, verdict: 'blocked', reason: '조건 없이 모든 행을 지운다' },
  { when: /(?:^|\()UPDATE\b(?!.*\bWHERE\b)/i, verdict: 'blocked', reason: '조건 없이 모든 행을 바꾼다' },
  { when: /\b(?:DISABLE|NO FORCE) ROW LEVEL SECURITY\b/i, verdict: 'blocked', reason: '행 단위 접근 제한을 끈다' },
  { when: /^GRANT\b.*\bTO\b.*\b(?:anon|authenticated|public)\b/i, verdict: 'blocked', reason: '공개 키로 접근하는 역할에 권한을 준다' },
  { when: /\bDELETE FROM\b.*\bWHERE\b/i, verdict: 'review', reason: '행을 지운다. 조건에 맞는 행 수를 먼저 확인' },
  { when: /(?:^|\()UPDATE\b.*\bWHERE\b/i, verdict: 'review', reason: '있는 행을 바꾼다. 조건에 맞는 행 수를 먼저 확인' },
  { when: /^ALTER TABLE .*\bALTER (?:COLUMN )?\S+ (?:SET DATA )?TYPE\b/i, verdict: 'review', reason: '칸의 타입을 바꾼다. 표 전체를 다시 쓰거나 값이 잘릴 수 있다' },
  { when: /^ALTER TABLE .*\bSET NOT NULL\b/i, verdict: 'review', reason: '빈 값이 있는 행이 있으면 실패하고, 확인하는 동안 표가 잠긴다' },
  { when: /^ALTER (?:TABLE|TYPE|SCHEMA) .*\bRENAME\b/i, verdict: 'review', reason: '이름을 바꾼다. 배포되는 동안 예전 코드가 옛 이름을 찾는다' },
  { when: /^ALTER TABLE .*\bADD (?:CONSTRAINT|UNIQUE|PRIMARY KEY|FOREIGN KEY|CHECK)\b/i, verdict: 'review', reason: '기존 행이 규칙에 맞지 않으면 실패한다' },
  { when: /^ALTER TABLE .*\bDROP (?:CONSTRAINT|DEFAULT|NOT NULL)\b/i, verdict: 'review', reason: '있던 규칙을 없앤다. 코드가 기대하는지 확인' },
  { when: /^DROP (?!TABLE\b|SCHEMA\b|DATABASE\b|MATERIALIZED VIEW\b|OWNED\b)/i, verdict: 'review', reason: '인덱스·뷰·함수 같은 것을 지운다. 쓰는 곳이 있는지 확인' },
];

/** 이 모양이면 데이터와 기존 동작에 영향이 없다고 본다. 목록에 없는 문장은 사람이 본다 */
const KNOWN_SAFE = /^(?:CREATE (?:TABLE|SEQUENCE|(?:UNIQUE )?INDEX|SCHEMA) |ALTER TABLE .*\b(?:ADD (?:COLUMN )?|ENABLE ROW LEVEL SECURITY|FORCE ROW LEVEL SECURITY)|COMMENT ON |REVOKE |BEGIN$|COMMIT$|SET (?:LOCAL )?(?:lock_timeout|statement_timeout)\b)/i;

const name = (s: string): string => s.replace(/"/g, '').replace(/^public\./i, '').toLowerCase();
const target = (sql: string, re: RegExp): string => name(re.exec(sql)?.[1] ?? '');

export function reviewSql({ file, sql }: MigrationFile): MigrationReview {
  const statements = splitSql(sql);
  const issues: SqlIssue[] = [];
  // 같은 파일에서 막 만든 표는 비어 있으므로 잠금이나 기존 행을 걱정하지 않는다
  const created = new Set(statements.map((s) => target(s.sql, /^CREATE TABLE (?:IF NOT EXISTS )?([\w."]+)/i)).filter(Boolean));
  for (const s of statements) {
    const table = target(s.sql, /^(?:ALTER TABLE (?:IF EXISTS )?(?:ONLY )?|CREATE (?:UNIQUE )?INDEX .*?\bON (?:ONLY )?)([\w."]+)/i);
    const fresh = created.has(table);
    const found: SqlIssue[] = RULES.filter((r) => r.when.test(s.sql) && !(fresh && r.verdict === 'review')).map(({ verdict, reason }) => ({ verdict, reason, line: s.line }));
    if (!fresh) {
      // ALTER TABLE 하나에 칸이 여러 개일 수 있어 칸마다 본다
      for (const column of s.sql.split(/\bADD COLUMN\b/i).slice(1)) {
        if (/\bNOT NULL\b/i.test(column) && !/\bDEFAULT\b/i.test(column)) found.push({ verdict: 'review', line: s.line, reason: '기본값 없이 필수 칸을 더한다. 행이 있는 표에서는 실패한다' });
      }
      if (/^CREATE (?:UNIQUE )?INDEX (?!CONCURRENTLY\b)/i.test(s.sql)) found.push({ verdict: 'review', line: s.line, reason: '기존 표에 인덱스를 만드는 동안 쓰기가 멈춘다. 표가 크면 CONCURRENTLY로 따로 실행' });
    }
    if (!found.length && !KNOWN_SAFE.test(s.sql)) found.push({ verdict: 'review', line: s.line, reason: '규칙에 없는 문장이다. 사람이 직접 확인' });
    issues.push(...found);
  }
  const verdict: Verdict = issues.some((i) => i.verdict === 'blocked') ? 'blocked' : issues.length || !statements.length ? 'review' : 'ok';
  return { file, verdict, statements: statements.length, issues };
}

/** 파일 내용만 읽는다. DB에 접속하지 않고 SQL을 실행하지 않는다 */
export const migrationReviewAgent: Agent<readonly MigrationFile[], MigrationReview[]> = {
  name: 'migration-review',
  run(files, ctx) {
    const reviews = files.map(reviewSql);
    for (const r of reviews) ctx.audit({ action: 'review-sql', target: r.file, outcome: r.verdict === 'blocked' ? 'refused' : 'ok' });
    return Promise.resolve(reviews);
  },
};
