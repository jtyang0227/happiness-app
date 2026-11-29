import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from './db.js';
import { BASE, IS_SPRING, call, signupAndLogin } from './helpers.js';

afterAll(closeDb);

/** SSE 스트림을 열어 이벤트를 모은다(테스트 전용 최소 파서) */
async function openStream(token: string) {
  const ctrl = new AbortController();
  const r = await fetch(`${BASE}/api/events/stream`, { headers: { Authorization: `Bearer ${token}`, 'X-Forwarded-For': `10.9.${Math.floor(Math.random() * 250)}.1` }, signal: ctrl.signal });
  const events: Array<{ event: string; data: any }> = [];
  const waiters: Array<() => void> = [];
  let buf = '';
  const pump = (async () => {
    const reader = r.body!.getReader();
    const dec = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          let ev = 'message'; let data = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event: ')) ev = line.slice(7);
            else if (line.startsWith('data: ')) data += line.slice(6);
          }
          if (data) { events.push({ event: ev, data: JSON.parse(data) }); waiters.splice(0).forEach((w) => w()); }
        }
      }
    } catch { /* 중단 */ }
  })();
  const waitFor = async (pred: (e: { event: string; data: any }) => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!events.some(pred)) {
      if (Date.now() > end) throw new Error(`이벤트 안 옴: ${JSON.stringify(events)}`);
      await Promise.race([new Promise<void>((res) => waiters.push(res)), new Promise((res) => setTimeout(res, 100))]);
    }
    return events.find(pred)!;
  };
  return { res: r, events, waitFor, close: async () => { ctrl.abort(); await pump; } };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Spring에는 없는 Nest 전용 경로(PLANNING_realtime-sse.md)
describe.skipIf(IS_SPRING)('실시간 신호 스트림', () => {
  it('토큰 없으면 401', async () => {
    const r = await call('GET', '/api/events/stream');
    expect(r.status).toBe(401);
  });

  it('연결 직후 ready, 약속 요청·메시지·문의가 당사자에게만 신호로 온다', async () => {
    const a = await signupAndLogin();
    const b = await signupAndLogin();
    const outsider = await signupAndLogin();
    const sb = await openStream(b.token);
    const so = await openStream(outsider.token);
    try {
      expect(sb.res.status).toBe(200);
      expect(sb.res.headers.get('content-type')).toMatch(/^text\/event-stream/);
      await sb.waitFor((e) => e.event === 'ready');
      await so.waitFor((e) => e.event === 'ready');

      const c = await call('POST', '/api/meets', { token: a.token, body: { receiverId: b.id, initialMessage: '안녕' } });
      expect(c.status).toBe(201);
      await sb.waitFor((e) => e.event === 'badge' && e.data.kind === 'meet');

      expect((await call('POST', `/api/meets/${c.body.id}/messages`, { token: a.token, body: { content: '내일 어때요' } })).status).toBe(201);
      expect((await sb.waitFor((e) => e.event === 'meet.message')).data).toEqual({ meetId: c.body.id });

      expect((await call('POST', '/api/inquiry', { body: { receiverMemberId: b.id, senderName: '고객', senderEmail: 'c@x.com', message: '문의' } })).status).toBe(201);
      await sb.waitFor((e) => e.event === 'badge' && e.data.kind === 'inquiry');

      await sleep(300);
      expect(so.events.map((e) => e.event)).toEqual(['ready']); // 남의 약속·문의 신호는 오지 않는다
    } finally {
      await sb.close();
      await so.close();
    }
  });
});
