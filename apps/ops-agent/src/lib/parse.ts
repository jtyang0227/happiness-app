import type { LogEntry, LogLevel } from '../types.ts';
import { mask } from './mask.ts';

/**
 * API 글자 로그: `2026-12-23T01:02:03.456Z ERROR request{id=… method=GET route=/api/x/{id}}: happiness_api_rs::error: 내용 at=src/routes/x.rs:44`
 * request{…}와 at=은 없을 수 있다. 모양은 apps/api-rs/src/observe.rs가 정한다
 */
const RUST = /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\s+(ERROR|WARN|INFO|DEBUG|TRACE)\s+(?:request\{id=(\w+) method=(\w+) route=(\S+)\}:\s+)?([\w:]+):\s?(.*)$/;
/** 오류 위치는 이 모듈만 찍는다. 다른 줄의 `at=`은 내용의 일부라 믿지 않는다 */
const ERROR_SOURCE = 'happiness_api_rs::error';
const CODE = /^src\/[\w/]+\.rs:\d+$/;
const PANIC = /^thread '[^']*' (?:\(\d+\) )?panicked at (.*)$/;

export interface ParsedLog {
  entries: LogEntry[];
  linesRead: number;
  /** 모양을 모르는 줄. 조용히 버리지 않고 보고서에 개수를 적는다 */
  linesSkipped: number;
}

type Fields = Record<string, unknown>;
const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null;
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

interface RawLine {
  at: string;
  level: string;
  source: string;
  message: string;
  id: string;
  method: string;
  route: string;
  code: string;
}

function readText(line: string): RawLine | null {
  const m = RUST.exec(line);
  if (!m) return null;
  const [, at = '', level = '', id = '', method = '', route = '', source = '', rest = ''] = m;
  const tail = source === ERROR_SOURCE ? / at=(\S+)$/.exec(rest) : null;
  const code = tail?.[1] ?? '';
  return { at, level, source, id, method, route, code, message: tail ? rest.slice(0, tail.index) : rest };
}

/** `LOG_FORMAT=json`일 때의 한 줄 */
function readJson(line: string): RawLine | null {
  if (!line.startsWith('{"timestamp"')) return null;
  try {
    const raw: unknown = JSON.parse(line);
    if (!isFields(raw) || !isFields(raw['fields'])) return null;
    const { timestamp, level, target, fields } = raw;
    const span = isFields(raw['span']) ? raw['span'] : {};
    const source = text(target);
    return {
      at: text(timestamp), level: text(level), source, message: text((fields as Fields)['message']),
      id: text(span['id']), method: text(span['method']), route: text(span['route']),
      code: source === ERROR_SOURCE ? text((fields as Fields)['at']) : '',
    };
  } catch {
    return null;
  }
}

function toEntry(r: RawLine, level: LogLevel): LogEntry {
  return {
    at: r.at, level, source: r.source, message: mask(r.message),
    requestId: /^[0-9a-f]{12}$/.test(r.id) ? r.id : null,
    route: /^[A-Z]+$/.test(r.method) && /^\/[\w/{}*.-]+$/.test(r.route) ? `${r.method} ${r.route}` : null,
    code: CODE.test(r.code) ? r.code : null,
  };
}

const NO_REQUEST = { requestId: null, route: null, code: null } as const;

function webError(line: string): LogEntry | null {
  const start = line.indexOf('{"tag":"client-error"');
  if (start < 0) return null;
  try {
    const raw: unknown = JSON.parse(line.slice(start));
    if (!isFields(raw)) return null;
    const { message, path } = raw;
    if (typeof message !== 'string') return null;
    return { at: null, level: 'ERROR', source: 'web', message: `${message}${typeof path === 'string' ? ` (화면 ${path})` : ''}`, ...NO_REQUEST };
  } catch {
    return null;
  }
}

export function parseLog(log: string): ParsedLog {
  const entries: LogEntry[] = [];
  let linesRead = 0;
  let linesSkipped = 0;
  for (const raw of log.split(/\r?\n/)) {
    // 색상 코드를 먼저 지워야 시각·등급을 읽을 수 있다
    const line = raw.replace(/\u001b\[[0-9;]*m/g, '').trim();
    if (!line) continue;
    linesRead++;
    const web = webError(line);
    if (web) {
      entries.push({ ...web, message: mask(web.message) });
      continue;
    }
    const api = readJson(line) ?? readText(line);
    if (api) {
      if (api.level === 'ERROR' || api.level === 'WARN') entries.push(toEntry(api, api.level));
      continue;
    }
    const panic = PANIC.exec(line);
    if (panic) {
      entries.push({ at: null, level: 'ERROR', source: 'panic', message: mask(`panicked at ${panic[1] ?? ''}`), ...NO_REQUEST });
      continue;
    }
    linesSkipped++;
  }
  return { entries, linesRead, linesSkipped };
}
