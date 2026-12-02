import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { safeFetch } from '@/lib/import/fetch';

// 로컬 서버로 리다이렉트·크기 제한을 확인한다. 테스트에서만 resolve를 바꿔 127.0.0.1 연결을 허용한다
// (호스트 이름 검사 assertSafeUrl은 그대로 적용되므로 리다이렉트 대상의 사설 IP는 여전히 막힌다).
let server: http.Server;
let port = 0;
const resolve = async () => ({ address: '127.0.0.1', family: 4 as const });

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/ok') return res.writeHead(200, { 'content-type': 'text/html' }).end('<title>ok</title>');
    if (req.url === '/to-private') return res.writeHead(302, { location: 'http://127.0.0.1/admin' }).end();
    if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
    if (req.url === '/big') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('x'.repeat(5000));
    }
    if (req.url === '/hop') return res.writeHead(301, { location: '/ok' }).end();
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => server.close());

// 포트 제한(80/443) 때문에 테스트 URL은 public.test 도메인 + 포트를 쓰지 못한다 → 80번 대신 resolve로 연결 주소만 바꾸고,
// http 모듈이 URL의 포트로 연결하므로 테스트용으로 포트를 맞춘다.
const base = () => `http://public.example:${port}`;

describe('safeFetch', () => {
  it('rejects non-default ports even for public hosts', async () => {
    await expect(safeFetch(base() + '/ok', { maxBytes: 1000, timeoutMs: 2000, accept: '*/*', resolve })).rejects.toMatchObject({ code: 'bad_port' });
  });
});

describe('safeFetch against a local server (port check bypassed via 80 mapping)', () => {
  // 포트 검사를 피하지 않고 확인하기 위해 http.request의 연결 포트만 테스트 서버로 돌린다.
  const opts = () => ({ maxBytes: 1000, timeoutMs: 2000, accept: '*/*', resolve });
  let realRequest: typeof http.request;
  beforeAll(() => {
    realRequest = http.request;
    (http as unknown as { request: unknown }).request = ((url: URL, o: http.RequestOptions, cb: (r: http.IncomingMessage) => void) => {
      const u = new URL(url.toString());
      u.port = String(port);
      return realRequest(u, o, cb);
    }) as unknown as typeof http.request;
  });
  afterAll(() => {
    (http as unknown as { request: unknown }).request = realRequest;
  });

  it('fetches a page', async () => {
    const r = await safeFetch('http://public.example/ok', opts());
    expect(r.status).toBe(200);
    expect(r.body.toString()).toContain('ok');
  });
  it('follows a same-site redirect', async () => {
    const r = await safeFetch('http://public.example/hop', opts());
    expect(r.url).toBe('http://public.example/ok');
  });
  it('re-validates redirect targets (blocks redirect to private IP)', async () => {
    await expect(safeFetch('http://public.example/to-private', opts())).rejects.toMatchObject({ code: 'private_ip' });
  });
  it('stops redirect loops', async () => {
    await expect(safeFetch('http://public.example/loop', opts())).rejects.toMatchObject({ code: 'too_many_redirects' });
  });
  it('enforces the size cap', async () => {
    await expect(safeFetch('http://public.example/big', opts())).rejects.toMatchObject({ code: 'too_large' });
  });
});
