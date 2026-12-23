import { randomUUID } from 'node:crypto';
import { healthAgent } from './agents/health.ts';
import { infrastructureAgent } from './agents/infrastructure.ts';
import { logAnalysisAgent, type LogAnalysisInput } from './agents/log-analysis.ts';
import { kubectl, type Kubectl } from './lib/kubectl.ts';
import type { SourceIndex } from './lib/locate.ts';
import { mask } from './lib/mask.ts';
import { parseLog } from './lib/parse.ts';
import type { Agent, AuditEvent, Finding, HealthResult, OpsReport, PodProblem } from './types.ts';

export interface RunInput {
  logText?: string;
  healthUrl?: string;
  /** DEV 쿠버네티스의 Pod 상태와 API 로그를 본다 */
  cluster?: boolean;
}

export interface Dependencies {
  index(): Promise<SourceIndex>;
  kubectl: Kubectl;
  health: Agent<{ url: string }, HealthResult>;
  logs: Agent<LogAnalysisInput, Finding[]>;
  infrastructure: Agent<{ kubectl: Kubectl }, PodProblem[]>;
  now(): Date;
}

export function defaultDependencies(index: () => Promise<SourceIndex>): Dependencies {
  return { index, kubectl, health: healthAgent, logs: logAnalysisAgent, infrastructure: infrastructureAgent, now: () => new Date() };
}

/** 받은 신호에 맞는 에이전트만 부르고 결과를 모은다. 한 에이전트가 실패해도 나머지는 계속한다 */
export async function orchestrate(input: RunInput, deps: Dependencies): Promise<{ report: OpsReport; audit: AuditEvent[] }> {
  const runId = randomUUID();
  const audit: AuditEvent[] = [];
  const report: OpsReport = { runId, createdAt: deps.now().toISOString(), health: null, pods: null, findings: [], failures: [], linesRead: 0, linesSkipped: 0 };

  async function run<I, O>(agent: Agent<I, O>, makeInput: () => I | Promise<I>): Promise<O | null> {
    const record = (d: Pick<AuditEvent, 'action' | 'target' | 'outcome'>): void => {
      audit.push({ at: deps.now().toISOString(), runId, agent: agent.name, ...d });
    };
    try {
      return await agent.run(await makeInput(), { audit: record });
    } catch (e) {
      const reason = mask(e instanceof Error ? e.message : String(e)).slice(0, 200);
      report.failures.push({ agent: agent.name, reason });
      record({ action: 'run', target: reason, outcome: 'failed' });
      return null;
    }
  }

  const { healthUrl } = input;
  let { logText } = input;
  if (healthUrl !== undefined) report.health = await run(deps.health, () => ({ url: healthUrl }));
  if (input.cluster) {
    report.pods = await run(deps.infrastructure, () => ({ kubectl: deps.kubectl }));
    if (logText === undefined && report.pods) {
      logText = await run<undefined, string>({ name: 'cluster-logs', run: async (_, ctx) => {
        const text = await deps.kubectl('apiLogs');
        ctx.audit({ action: 'kubectl-logs', target: 'deployment/api', outcome: 'ok' });
        return text;
      } }, () => undefined) ?? undefined;
    }
  }
  if (logText !== undefined) {
    const parsed = parseLog(logText);
    report.linesRead = parsed.linesRead;
    report.linesSkipped = parsed.linesSkipped;
    report.findings = (await run(deps.logs, async () => ({ entries: parsed.entries, index: await deps.index() }))) ?? [];
  }
  return { report, audit };
}
