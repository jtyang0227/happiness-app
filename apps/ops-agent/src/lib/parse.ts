import type { LogEntry, LogLevel } from '../types.ts';
import { mask } from './mask.ts';

/** tracing_subscriber::fmt() 기본 모양: `2026-12-23T01:02:03.456Z ERROR happiness_api_rs::error: 내용` */
const RUST = /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\s+(ERROR|WARN|INFO|DEBUG|TRACE)\s+([\w:]+):\s?(.*)$/;
const PANIC = /^thread '[^']*' (?:\(\d+\) )?panicked at (.*)$/;

export interface ParsedLog {
  entries: LogEntry[];
  linesRead: number;
  /** 모양을 모르는 줄. 조용히 버리지 않고 보고서에 개수를 적는다 */
  linesSkipped: number;
}

function webError(line: string): LogEntry | null {
  const start = line.indexOf('{"tag":"client-error"');
  if (start < 0) return null;
  try {
    const raw: unknown = JSON.parse(line.slice(start));
    if (typeof raw !== 'object' || raw === null) return null;
    const { message, path } = raw as Record<string, unknown>;
    if (typeof message !== 'string') return null;
    return { at: null, level: 'ERROR', source: 'web', message: `${message}${typeof path === 'string' ? ` (화면 ${path})` : ''}` };
  } catch {
    return null;
  }
}

export function parseLog(text: string): ParsedLog {
  const entries: LogEntry[] = [];
  let linesRead = 0;
  let linesSkipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    // 색상 코드를 먼저 지워야 시각·등급을 읽을 수 있다
    const line = raw.replace(/\u001b\[[0-9;]*m/g, '').trim();
    if (!line) continue;
    linesRead++;
    const web = webError(line);
    if (web) {
      entries.push({ ...web, message: mask(web.message) });
      continue;
    }
    const rust = RUST.exec(line);
    if (rust) {
      const [, at = '', level = '', source = '', message = ''] = rust;
      if (level === 'ERROR' || level === 'WARN') entries.push({ at, level: level satisfies LogLevel, source, message: mask(message) });
      continue;
    }
    const panic = PANIC.exec(line);
    if (panic) {
      entries.push({ at: null, level: 'ERROR', source: 'panic', message: mask(`panicked at ${panic[1] ?? ''}`) });
      continue;
    }
    linesSkipped++;
  }
  return { entries, linesRead, linesSkipped };
}
