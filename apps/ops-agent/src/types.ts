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
}

export interface CodeLocation {
  /** 저장소 기준 경로 */
  file: string;
  line: number;
  /** 모든 500이 거쳐 가는 공통 지점이면 true. 실제 원인은 다른 곳에 있다 */
  shared: boolean;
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
  findings: Finding[];
  /** 실패한 에이전트가 있으면 "문제 없음"이라고 말할 수 없다 */
  failures: AgentFailure[];
  linesRead: number;
  linesSkipped: number;
}
