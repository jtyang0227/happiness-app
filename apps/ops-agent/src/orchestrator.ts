import { randomUUID } from 'node:crypto';
import { healthAgent } from './agents/health.ts';
import { logAnalysisAgent, type LogAnalysisInput } from './agents/log-analysis.ts';
import type { LogSite } from './lib/locate.ts';
import { mask } from './lib/mask.ts';
import { parseLog } from './lib/parse.ts';
import type { Agent, AuditEvent, Finding, HealthResult, OpsReport } from './types.ts';

export interface RunInput {
  logText?: string;
  healthUrl?: string;
}

export interface Dependencies {
  sites(): Promise<LogSite[]>;
  health: Agent<{ url: string }, HealthResult>;
  logs: Agent<LogAnalysisInput, Finding[]>;
  now(): Date;
}

export function defaultDependencies(sites: () => Promise<LogSite[]>): Dependencies {
  return { sites, health: healthAgent, logs: logAnalysisAgent, now: () => new Date() };
}

/** 받은 신호에 맞는 에이전트만 부르고 결과를 모은다. 한 에이전트가 실패해도 나머지는 계속한다 */
export async function orchestrate(input: RunInput, deps: Dependencies): Promise<{ report: OpsReport; audit: AuditEvent[] }> {
  const runId = randomUUID();
  const audit: AuditEvent[] = [];
  const report: OpsReport = { runId, createdAt: deps.now().toISOString(), health: null, findings: [], failures: [], linesRead: 0, linesSkipped: 0 };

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

  const { healthUrl, logText } = input;
  if (healthUrl !== undefined) report.health = await run(deps.health, () => ({ url: healthUrl }));
  if (logText !== undefined) {
    const parsed = parseLog(logText);
    report.linesRead = parsed.linesRead;
    report.linesSkipped = parsed.linesSkipped;
    report.findings = (await run(deps.logs, async () => ({ entries: parsed.entries, sites: await deps.sites() }))) ?? [];
  }
  return { report, audit };
}
