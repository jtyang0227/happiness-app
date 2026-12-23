import type { NextRequest } from 'next/server';
import { normalizeReport } from '../../../../src/monitor/scrub';

/**
 * 화면 오류 받기 → Vercel 함수 로그 한 줄. 아무나 부를 수 있는 주소라 우리 화면에서 온 것만, 짧게, 1분에 60건까지만 남긴다.
 * (한도는 서버 인스턴스마다 따로 센다 — 로그가 넘치지 않게 하는 용도라 정확할 필요는 없다)
 */
const MAX_BODY = 8000;
const PER_MINUTE = 60;
let windowStart = 0;
let count = 0;

export async function POST(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if (site !== 'same-origin') return new Response(null, { status: 403 });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return new Response(null, { status: 413 });

  const now = Date.now();
  if (now - windowStart > 60000) { windowStart = now; count = 0; }
  if (++count > PER_MINUTE) return new Response(null, { status: 429 });

  const text = await request.text();
  if (text.length > MAX_BODY) return new Response(null, { status: 413 });
  let input: unknown;
  try { input = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  const report = normalizeReport(input);
  if (!report) return new Response(null, { status: 400 });

  console.error(JSON.stringify({ tag: 'client-error', commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null, ...report }));
  return new Response(null, { status: 204 });
}
