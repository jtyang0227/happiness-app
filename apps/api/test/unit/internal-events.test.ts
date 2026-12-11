import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { internalEventsMiddleware, parseInternalEvent } from '../../src/common/internal-events.js';
import { EventBus } from '../../src/events/event-bus.service.js';

const TOKEN = 'a'.repeat(40);

describe('parseInternalEvent', () => {
  it('배지·약속 메시지만, 모양이 맞을 때만 받는다', () => {
    expect(parseInternalEvent({ memberIds: [3], event: { event: 'badge', data: { kind: 'inquiry' } } }))
      .toEqual({ memberIds: [3], event: { event: 'badge', data: { kind: 'inquiry' } } });
    expect(parseInternalEvent({ memberIds: [3, 4], event: { event: 'meet.message', data: { meetId: 9, x: 1 } } }))
      .toEqual({ memberIds: [3, 4], event: { event: 'meet.message', data: { meetId: 9 } } });
    for (const bad of [
      null, [], { memberIds: [], event: { event: 'badge', data: { kind: 'inquiry' } } },
      { memberIds: [0], event: { event: 'badge', data: { kind: 'inquiry' } } },
      { memberIds: ['3'], event: { event: 'badge', data: { kind: 'inquiry' } } },
      { memberIds: [3], event: { event: 'ready', data: {} } },
      { memberIds: [3], event: { event: 'badge', data: { kind: 'x' } } },
      { memberIds: [3], event: { event: 'meet.message', data: { meetId: 1.5 } } },
      { memberIds: Array.from({ length: 501 }, (_, i) => i + 1), event: { event: 'badge', data: { kind: 'meet' } } },
    ]) expect(parseInternalEvent(bad)).toBeNull();
  });
});

describe('internalEventsMiddleware', () => {
  const bus = new EventBus();
  const got = vi.fn();
  bus.subscribe(5, got, () => {});
  let server: Server;
  let port = 0;
  beforeAll(async () => {
    const mw = internalEventsMiddleware(bus, TOKEN);
    // Express처럼 next()면 다음(여기서는 404) — 미들웨어는 req.url·status·end만 쓴다
    server = createServer((req, res) => {
      const r = Object.assign(res, { status: (n: number) => { res.statusCode = n; return r; } });
      mw(req as never, r as never, () => { res.statusCode = 404; res.end('none'); });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const post = (body: string, token?: string) => new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: '/internal/events', method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { 'x-internal-token': token } : {}) } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on('error', reject);
    req.end(body);
  });

  it('비밀이 맞으면 버스로 보내고 204, 틀리거나 없으면 없는 경로(다음 미들웨어)', async () => {
    const body = JSON.stringify({ memberIds: [5], event: { event: 'badge', data: { kind: 'inquiry' } } });
    expect((await post(body, TOKEN)).status).toBe(204);
    expect(got).toHaveBeenCalledWith({ event: 'badge', data: { kind: 'inquiry' } });
    got.mockClear();
    expect(await post(body, 'b'.repeat(40))).toEqual({ status: 404, text: 'none' });
    expect(await post(body)).toEqual({ status: 404, text: 'none' });
    expect(got).not.toHaveBeenCalled();
  });

  it('깨진 본문은 400, 너무 크면 413', async () => {
    expect((await post('{', TOKEN)).status).toBe(400);
    expect((await post(JSON.stringify({ memberIds: [5], event: { event: 'ready' } }), TOKEN)).status).toBe(400);
    expect((await post(JSON.stringify({ pad: 'x'.repeat(20000) }), TOKEN)).status).toBe(413);
  });
});
