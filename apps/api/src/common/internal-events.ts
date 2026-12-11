import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type { StreamEvent } from '@happiness/api-contract';
import type { EventBus } from '../events/event-bus.service.js';

/**
 * Rust 앞단(apps/api-rs)이 처리한 요청에서 생긴 실시간 신호를 이 프로세스의 SSE 버스로 넘기는 내부 경로.
 * SSE 연결(GET /api/events/stream)은 아직 TS가 들고 있어서, 문의·약속처럼 Rust로 옮긴 경로의 신호는 여기로 온다.
 * - 앞단 뒤(API_FRONT=1, 127.0.0.1)에서 INTERNAL_TOKEN(32자 이상)이 있을 때만 붙인다 — main.ts
 * - 비밀이 틀리거나 루프백이 아니면 없는 경로처럼 다음으로 넘긴다(404 C004). 앞단은 바깥 요청의 이 헤더를 지운다
 * - 본문 파서보다 먼저 돌므로 본문을 직접 읽는다(16KB까지)
 */
export const INTERNAL_EVENTS_PATH = '/internal/events';
export const INTERNAL_TOKEN_HEADER = 'x-internal-token';
const MAX_BYTES = 16 * 1024;
const MAX_MEMBERS = 500;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** 받은 본문 → 보낼 대상·신호 (모양이 틀리면 null) */
export function parseInternalEvent(body: unknown): { memberIds: number[]; event: StreamEvent } | null {
  if (body == null || typeof body !== 'object') return null;
  const { memberIds, event } = body as { memberIds?: unknown; event?: unknown };
  if (!Array.isArray(memberIds) || memberIds.length === 0 || memberIds.length > MAX_MEMBERS) return null;
  if (!memberIds.every((id) => Number.isSafeInteger(id) && (id as number) > 0)) return null;
  if (event == null || typeof event !== 'object') return null;
  const { event: name, data } = event as { event?: unknown; data?: unknown };
  if (name === 'badge') {
    const kind = (data as { kind?: unknown } | null)?.kind;
    if (kind !== 'inquiry' && kind !== 'meet' && kind !== 'gathering') return null;
    return { memberIds: memberIds as number[], event: { event: 'badge', data: { kind } } };
  }
  if (name === 'meet.message') {
    const meetId = (data as { meetId?: unknown } | null)?.meetId;
    if (!Number.isSafeInteger(meetId) || (meetId as number) <= 0) return null;
    return { memberIds: memberIds as number[], event: { event: 'meet.message', data: { meetId: meetId as number } } };
  }
  return null;
}

function sameToken(given: unknown, expected: Buffer): boolean {
  const g = Buffer.from(typeof given === 'string' ? given : '');
  return g.length === expected.length && timingSafeEqual(g, expected);
}

export function internalEventsMiddleware(bus: EventBus, token: string) {
  const expected = Buffer.from(token);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST' || (req.url ?? '').split('?')[0] !== INTERNAL_EVENTS_PATH) return next();
    if (!LOOPBACK.has(req.socket.remoteAddress ?? '') || !sameToken(req.headers[INTERNAL_TOKEN_HEADER], expected)) return next();
    const chunks: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BYTES) tooBig = true;
      else chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return void res.status(413).end();
      let parsed: ReturnType<typeof parseInternalEvent> = null;
      try {
        parsed = parseInternalEvent(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        parsed = null;
      }
      if (!parsed) return void res.status(400).end();
      bus.emit(parsed.memberIds, parsed.event);
      res.status(204).end();
    });
    req.on('error', () => res.status(400).end());
  };
}
