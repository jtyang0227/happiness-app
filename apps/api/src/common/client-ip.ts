import type { Request } from 'express';
import { header } from './xss-query.middleware.js';

/**
 * Spring common/web/ClientIp — APP_CLIENT_IP_HEADER(예: CF-Connecting-IP) → X-Forwarded-For → 소켓 주소.
 * APP_TRUSTED_PROXY_HOPS=N(1~10)이면 X-Forwarded-For의 오른쪽에서 N번째(우리 프록시가 덧붙인 값, 클라이언트가 못 바꿈), 아니면 첫 값.
 *
 * Render는 모든 서비스 앞에 Cloudflare를 두고(클라이언트 → Cloudflare → Render 프록시 → 앱), Cloudflare는 클라이언트가 보낸
 * CF-Connecting-IP를 버리고 실제 주소로 바꿔 넣는다 → 운영(render.yaml)은 APP_CLIENT_IP_HEADER=CF-Connecting-IP가 맞다.
 * 이때 X-Forwarded-For는 "…클라이언트가 보낸 값, 실제 주소, Cloudflare 엣지 주소" 꼴이라 HOPS=1은 Cloudflare 엣지 주소를
 * 고른다 — 여러 사용자가 한 칸을 나눠 써 전역 제한(1분 100번)에 함께 걸린다. Render에서 HOPS를 쓰지 말 것.
 */
const HOPS = (() => {
  const n = Number.parseInt(process.env.APP_TRUSTED_PROXY_HOPS ?? '', 10);
  return Number.isFinite(n) ? Math.max(0, Math.min(n, 10)) : 0;
})();

export function clientIp(req: Request): string {
  const trustedHeader = process.env.APP_CLIENT_IP_HEADER?.trim();
  if (trustedHeader) {
    const v = header(req, trustedHeader)?.trim();
    if (v) return v;
  }
  const fwd = header(req, 'x-forwarded-for');
  if (fwd && fwd.trim()) {
    const parts = fwd.split(',');
    if (HOPS > 0) {
      const v = parts[Math.max(0, parts.length - HOPS)].trim();
      if (v) return v;
    }
    return parts[0].trim();
  }
  return req.socket.remoteAddress ?? '';
}
