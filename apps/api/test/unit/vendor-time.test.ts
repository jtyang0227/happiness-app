import { beforeEach, describe, expect, it } from 'vitest';
import { allowedVendorHost, clearVendorTimeCache, offsetFromDate, readVendorTime } from '../../src/gathering/vendor-time.js';

describe('예매처 시각 맞추기', () => {
  beforeEach(clearVendorTimeCache);

  it('허용 목록 호스트만, http(s)·기본 포트만', () => {
    expect(allowedVendorHost('https://ticket.melon.com/performance/index.htm?prodId=1')).toBe('ticket.melon.com');
    expect(allowedVendorHost('https://www.ticketlink.co.kr/product/1')).toBe('www.ticketlink.co.kr');
    expect(allowedVendorHost('https://tickets.interpark.com/goods/1')).toBe('tickets.interpark.com');
    expect(allowedVendorHost('https://evil-melon.com/')).toBeNull();
    expect(allowedVendorHost('https://melon.com.evil.io/')).toBeNull();
    expect(allowedVendorHost('ftp://ticket.melon.com/')).toBeNull();
    expect(allowedVendorHost('https://ticket.melon.com:8443/')).toBeNull();
    expect(allowedVendorHost('http://localhost/')).toBeNull();
    expect(allowedVendorHost(null)).toBeNull();
  });

  it('Date 헤더 → 차이(왕복 가운데 + 0.5초), 너무 느리면 버림', () => {
    const t0 = Date.parse('2026-12-05T11:00:00Z');
    expect(offsetFromDate('Sat, 05 Dec 2026 11:00:03 GMT', t0, t0 + 200)).toBe(3400);
    expect(offsetFromDate('Sat, 05 Dec 2026 11:00:03 GMT', t0, t0 + 2500)).toBeNull();
    expect(offsetFromDate('nope', t0, t0)).toBeNull();
    expect(offsetFromDate(null, t0, t0)).toBeNull();
  });

  it('HEAD 1번·첫 화면만, 같은 호스트는 30초 캐시, 실패하면 available false', async () => {
    let clock = Date.parse('2026-12-05T11:00:00Z');
    const calls: { url: string; method?: string }[] = [];
    const fetcher = async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method });
      return new Response(null, { headers: { date: 'Sat, 05 Dec 2026 11:00:01 GMT' } });
    };
    const a = await readVendorTime('https://ticket.melon.com/x?y=1', fetcher, () => clock);
    expect(a).toEqual({ available: true, host: 'ticket.melon.com', offsetMs: 1500 });
    expect(calls).toEqual([{ url: 'https://ticket.melon.com/', method: 'HEAD' }]);
    clock += 10_000;
    await readVendorTime('https://ticket.melon.com/other', fetcher, () => clock);
    expect(calls).toHaveLength(1);
    clock += 30_000;
    await readVendorTime('https://ticket.melon.com/other', fetcher, () => clock);
    expect(calls).toHaveLength(2);
    const fail = await readVendorTime('https://www.yes24.com/', async () => { throw new Error('down'); }, () => clock);
    expect(fail).toEqual({ available: false, host: 'www.yes24.com', offsetMs: null });
    const outside = await readVendorTime('https://example.com/', fetcher, () => clock);
    expect(outside).toEqual({ available: false, host: null, offsetMs: null });
    expect(calls).toHaveLength(2);
  });
});
