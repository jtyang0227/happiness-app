import { Controller, Get, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { StreamEvent } from '@happiness/api-contract';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { JwtService } from '../auth/jwt.service.js';
import { EventBus } from './event-bus.service.js';

export const PING_MS = 25_000;

/**
 * GET /api/events/stream — 로그인 회원에게 실시간 신호(SSE). Spring에는 없는 경로(컷오버 뒤 기능).
 * - 인증은 다른 경로와 같은 Authorization 헤더(EventSource 대신 fetch 스트림으로 읽는다 — 토큰을 URL에 싣지 않음)
 * - 25초마다 `: ping`(프록시 유휴 타임아웃 방지), access token 만료 시각에 서버가 닫는다 → 클라이언트가 재발급 후 재연결
 */
@Controller('api/events')
export class EventsController {
  constructor(private readonly bus: EventBus, private readonly jwt: JwtService) {}

  @Get('stream')
  stream(@CurrentUser() user: AuthUser, @Req() req: Request, @Res() res: Response) {
    const token = req.headers.authorization!.slice(7); // 가드가 이미 검증함
    const ttl = this.jwt.remainingMs(this.jwt.verify(token));

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.socket?.setNoDelay(true);

    let closed = false;
    const write = (chunk: string) => { if (!closed) res.write(chunk); };
    const send = (e: StreamEvent) => write(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);

    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(ping);
      clearTimeout(expire);
      unsubscribe();
      res.end();
    };
    const unsubscribe = this.bus.subscribe(user.id, send, close);
    const ping = setInterval(() => write(': ping\n\n'), PING_MS);
    const expire = setTimeout(close, ttl);
    req.on('close', close);

    write('retry: 3000\n\n');
    send({ event: 'ready', data: {} });
  }
}
