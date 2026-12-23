/** 에이전트들이 주고받는 타입. 모든 에이전트는 Agent<입력, 출력> 하나만 구현하므로 따로 시험할 수 있다. */

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export const SEVERITY_ORDER: readonly Severity[] = ['critical', 'high', 'medium', 'low'];

export type LogLevel = 'ERROR' | 'WARN';

/** 가림 처리를 마친 로그 한 줄. 원문은 이 타입에 담지 않는다. */
export interface LogEntry {
  at: string | null;
  level: LogLevel;
  /** Rust 모듈 경로(happiness_api_rs::error) 또는 'web' */
  source: string;
  message: string;
  /** API가 요청마다 붙인 번호와 경로 틀(`GET /api/photos/{id}`). 요청 밖에서 난 줄이나 예전 로그에는 없다 */
  requestId: string | null;
  route: string | null;
  /** API가 찍은 오류 위치(`src/routes/x.rs:44`) */
  code: string | null;
}

/** error: 오류가 난 줄, handler: 그 요청을 처리한 함수, log: 로그를 남긴 줄, shared: 여러 오류가 거치는 공통 지점이라 원인이 아님 */
export type LocationRole = 'error' | 'handler' | 'log' | 'shared';

export interface CodeLocation {
  /** 저장소 기준 경로 */
  file: string;
  line: number;
  role: LocationRole;
}

/** 로그에서 반복된 문제 하나 */
export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  count: number;
  firstAt: string | null;
  lastAt: string | null;
  sample: string;
  locations: CodeLocation[];
  /** 오류가 난 요청 경로와 로그에서 찾아볼 요청 번호. 각각 최대 3개 */
  routes: string[];
  requestIds: string[];
  /** 확정된 원인이 아니라 규칙으로 고른 후보 */
  possibleCause: string | null;
  nextCheck: string;
}

export type HealthState = 'up' | 'sleeping' | 'down';
export interface HealthResult {
  state: HealthState;
  detail: string;
  commit: string | null;
}

/** 쿠버네티스(DEV)에서 찾은 고장 하나 */
export interface PodProblem {
  severity: Severity;
  target: string;
  reason: string;
  detail: string;
  nextCheck: string;
}

export type Verdict = 'blocked' | 'review' | 'ok';
export interface SqlIssue {
  verdict: Exclude<Verdict, 'ok'>;
  line: number;
  reason: string;
}
export interface MigrationReview {
  file: string;
  verdict: Verdict;
  statements: number;
  issues: SqlIssue[];
}

/** 수정 PR을 올리기 전 검사에서 걸린 것. file이 null이면 변경 전체에 대한 말이다 */
export interface ChangeIssue {
  verdict: Exclude<Verdict, 'ok'>;
  reason: string;
  file: string | null;
  line: number | null;
}
export interface ChangeReview {
  branch: string;
  verdict: Verdict;
  files: number;
  lines: number;
  issues: ChangeIssue[];
  /** 사람이나 Claude가 돌려야 하는 검사 명령 */
  checks: string[];
}

export interface AgentContext {
  audit(event: AuditDetail): void;
}

export interface Agent<I, O> {
  readonly name: string;
  run(input: I, ctx: AgentContext): Promise<O>;
}

export interface AuditDetail {
  action: string;
  target: string;
  outcome: 'ok' | 'failed' | 'refused';
}
export interface AuditEvent extends AuditDetail {
  at: string;
  runId: string;
  agent: string;
}

export interface AgentFailure {
  agent: string;
  reason: string;
}

export interface OpsReport {
  runId: string;
  createdAt: string;
  health: HealthResult | null;
  /** null = 확인하지 않음 */
  pods: PodProblem[] | null;
  findings: Finding[];
  /** 실패한 에이전트가 있으면 "문제 없음"이라고 말할 수 없다 */
  failures: AgentFailure[];
  linesRead: number;
  linesSkipped: number;
}
