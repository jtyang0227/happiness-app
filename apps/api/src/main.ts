import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { xssQueryMiddleware } from './common/xss-query.middleware.js';
import { securityHeaders } from './common/security-headers.js';
import { rateLimitMiddleware } from './common/rate-limit.middleware.js';
import { ipBlockMiddleware, scannerBlockMiddleware } from './common/ip-block.middleware.js';
import { TokenStore } from './auth/token-store.js';
import { EventBus } from './events/event-bus.service.js';
import { internalEventsMiddleware } from './common/internal-events.js';

async function bootstrap() {
  // DB의 timestamp without time zone을 Spring(LocalDateTime, UTC 서버)과 같은 값으로 읽고 쓰기 위해 UTC로 고정
  process.env.TZ = process.env.TZ ?? 'UTC';
  const app = await NestFactory.create(AppModule, { logger: ['log', 'warn', 'error'] });
  const origins = (process.env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:3000,http://localhost:19006,http://localhost:8081')
    .split(',').map((s) => s.trim()).filter(Boolean);
  // Spring SecurityConfig.corsConfigurationSource와 같은 목록
  app.enableCors({
    origin: origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // Spring corsConfigurationSource와 같은 목록 — 예전 '*'는 Fetch 표준상 Authorization을 덮지 못하고(브라우저에 따라
    // preflight 차단), 필요 없는 헤더까지 허용했다
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Trace-Id', 'X-Requested-With', 'Accept', 'X-Device-Id'],
    exposedHeaders: ['X-Trace-Id'],
    credentials: true,
    maxAge: 3600,
  });
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use(securityHeaders());
  // Rust 앞단(apps/api-rs) 뒤에서 돌 때(API_FRONT=1): IP 차단·스캐너 차단·전역 속도 제한은 앞단이 이미 했으므로 다시 하지 않고
  // (Redis 명령·버킷 이중 사용 방지), 같은 컨테이너 안에서만 받도록 127.0.0.1에 연다. CORS·보안 헤더는 상태가 없어 그대로 둔다.
  const behindFront = ['1', 'true', 'rust'].includes(String(process.env.API_FRONT ?? '').toLowerCase());
  if (!behindFront) {
    // Spring 순서: IpBlockFilter → (Security) → RateLimitFilter → ApiAccessInterceptor
    const tokens = app.get(TokenStore);
    app.use(ipBlockMiddleware((ip) => tokens.isIpBlocked(ip)));
    app.use(scannerBlockMiddleware);
    app.use(rateLimitMiddleware());
  } else {
    // Rust로 옮긴 경로의 실시간 신호(문의·약속) → 이 프로세스의 SSE 버스. 비밀이 없으면 붙이지 않는다(그 영역은 앞단이 TS로 넘긴다)
    const internalToken = process.env.INTERNAL_TOKEN ?? '';
    if (internalToken.length >= 32) app.use(internalEventsMiddleware(app.get(EventBus), internalToken));
  }
  app.use(xssQueryMiddleware);
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 8090);
  if (behindFront) await app.listen(port, '127.0.0.1');
  else await app.listen(port);
  console.log(`happiness-api listening on ${port}${behindFront ? ' (127.0.0.1, Rust 앞단 뒤)' : ''}`);
}
bootstrap();
