import { createHash } from 'node:crypto';
import { locate, type SourceIndex } from '../lib/locate.ts';
import { SEVERITY_ORDER, type Agent, type Finding, type LogEntry, type Severity } from '../types.ts';

export interface LogAnalysisInput {
  entries: readonly LogEntry[];
  index: SourceIndex;
}

interface Rule {
  when: RegExp;
  severity: Severity;
  cause: string;
  next: string;
}

/** 위에서부터 처음 맞는 규칙 하나를 쓴다 */
const RULES: readonly Rule[] = [
  { when: /시작할 수 없습니다/, severity: 'critical', cause: '필수 설정이 없어 서버가 시작하지 못함', next: '메시지에 적힌 환경 변수가 있는지 확인(값은 보지 않는다)' },
  { when: /relation .* does not exist|column .* does not exist/i, severity: 'critical', cause: '코드가 기대하는 표나 칸이 DB에 없음', next: 'prisma/migrations 중 운영에 반영되지 않은 것이 있는지 확인. DDL 실행은 승인 뒤에' },
  { when: /pool timed out|too many connections|remaining connection slots/i, severity: 'high', cause: 'DB에 연결하지 못했거나 연결이 모자람', next: 'DB가 켜져 있는지 먼저 보고, 켜져 있으면 같은 시각의 느린 쿼리와 배치 실행을 확인' },
  { when: /syntax error at or near/i, severity: 'high', cause: '코드가 만든 SQL 문장이 틀림', next: '요청 값이 일부 비었을 때 SQL이 어떻게 조립되는지 확인하고, 그 경우를 시험으로 만든다' },
  { when: /JWT_SECRET/, severity: 'high', cause: '로그인 서명 키 설정 문제. 재시작마다 로그인이 풀린다', next: '운영 환경 변수에 JWT_SECRET이 있는지 확인' },
  { when: /connection (?:refused|reset|closed)|broken pipe|error communicating with database|failed to lookup address/i, severity: 'high', cause: 'DB나 외부 서비스와 연결이 끊김', next: 'Supabase·Upstash 상태와 일시정지 여부를 확인' },
  { when: /panicked at/, severity: 'high', cause: '처리하지 못한 예외 상황(panic)', next: 'panic 위치의 코드와 입력을 확인' },
  { when: /unique constraint/i, severity: 'medium', cause: '중복 값 검사를 통과한 뒤 DB에서 거절됨', next: '동시에 두 번 눌렀을 때의 처리와 중복 검사 규칙을 확인' },
  { when: /timed? ?out|시간 초과/i, severity: 'medium', cause: '응답이 제한 시간을 넘김', next: '대상 서비스 상태와 제한 시간을 확인' },
  { when: /Gemini.*\b429\b/, severity: 'low', cause: 'AI 무료 한도 초과', next: '호출 횟수를 확인. 앱은 기본 문구로 계속 동작한다' },
];

/** 숫자·따옴표 안 값만 다른 줄을 같은 문제로 묶는다 */
export function fingerprint(entry: LogEntry): string {
  const shape = entry.message.replace(/"[^"]*"|'[^']*'/g, '"…"').replace(/\d+/g, '#');
  return createHash('sha256').update(`${entry.level}|${entry.source}|${shape}`).digest('hex').slice(0, 10);
}

/** 많이 나온 순서로 서로 다른 값 3개까지 */
function top<T>(values: readonly T[], key: (v: T) => string): T[] {
  const seen = new Map<string, { value: T; count: number }>();
  for (const value of values) {
    const hit = seen.get(key(value));
    if (hit) hit.count++;
    else seen.set(key(value), { value, count: 1 });
  }
  return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 3).map((s) => s.value);
}

function severityOf(level: LogEntry['level'], message: string, count: number): Severity {
  if (level === 'WARN') return 'low';
  if (message.includes('Unhandled exception') || count >= 20) return 'high';
  return 'medium';
}

export const logAnalysisAgent: Agent<LogAnalysisInput, Finding[]> = {
  name: 'log-analysis',
  async run({ entries, index }, ctx) {
    const groups = new Map<string, LogEntry[]>();
    for (const e of entries) {
      const key = fingerprint(e);
      const group = groups.get(key);
      if (group) group.push(e);
      else groups.set(key, [e]);
    }
    const findings: Finding[] = [];
    for (const [id, group] of groups) {
      const first = group[0];
      if (!first) continue;
      const rule = RULES.find((r) => r.when.test(first.message));
      const times = group.flatMap((e) => (e.at ? [e.at] : [])).sort();
      findings.push({
        id,
        severity: rule?.severity ?? severityOf(first.level, first.message, group.length),
        title: first.message.slice(0, 100),
        count: group.length,
        firstAt: times[0] ?? null,
        lastAt: times.at(-1) ?? null,
        sample: first.message,
        // 같은 문장이 여러 곳에서 나올 수 있어(예: DB 연결 부족) 위치 묶음을 3개까지 보인다
        locations: first.source === 'web' ? [] : top(group.map((e) => locate(e, index)), (l) => JSON.stringify(l)).flat(),
        routes: top(group.flatMap((e) => (e.route && index.handlers.has(e.route) ? [e.route] : [])), String),
        requestIds: group.flatMap((e) => e.requestId ?? []).slice(-3),
        possibleCause: rule?.cause ?? null,
        nextCheck: rule?.next ?? '맞는 규칙이 없다. 로그와 코드 위치를 사람이 확인',
      });
    }
    findings.sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || b.count - a.count);
    ctx.audit({ action: 'analyze-log', target: `${entries.length}줄 → ${findings.length}건`, outcome: 'ok' });
    return findings;
  },
};
