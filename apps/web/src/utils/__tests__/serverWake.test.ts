import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToastItem } from '../toast';

describe('서버가 깨어나는 동안 알림', () => {
  let list: ToastItem[] = [];
  let off = () => {};
  let trackRequest: typeof import('../serverWake').trackRequest;
  let wakeServer: typeof import('../serverWake').wakeServer;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    sessionStorage.clear();
    vi.stubGlobal('window', { location: { pathname: '/explore' } });
    const t = await import('../toast');
    t.resetToasts();
    off = t.subscribeToasts(l => { list = l; });
    ({ trackRequest, wakeServer } = await import('../serverWake'));
  });
  afterEach(() => { off(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('6초 넘게 답이 없으면 하나만 띄우고, 첫 응답에 거둔다', () => {
    const a = trackRequest();
    trackRequest();
    vi.advanceTimersByTime(5_900);
    expect(list).toHaveLength(0);
    vi.advanceTimersByTime(200);
    expect(list).toHaveLength(1);
    a(true);
    expect(list).toHaveLength(0);
  });

  it('방금 답한 서버라면 오래 걸리는 요청(AI 답)에도 띄우지 않는다', () => {
    trackRequest()(true);
    trackRequest();
    vi.advanceTimersByTime(20_000);
    expect(list).toHaveLength(0);
  });

  it('모두 실패로 끝나면 거두고, 첫 화면 전시에는 띄우지 않는다', () => {
    const a = trackRequest();
    vi.advanceTimersByTime(7_000);
    a(false);
    expect(list).toHaveLength(0);
    for (const wall of ['/', '/exhibitions/wall/blocks']) {
      window.location.pathname = wall;
      const b = trackRequest();
      vi.advanceTimersByTime(7_000);
      expect(list).toHaveLength(0);
      b(false);
    }
    window.location.pathname = '/exhibitions/hall';   // 걷는 전시장은 저장·불러오기가 있어 알려 준다
    trackRequest();
    vi.advanceTimersByTime(7_000);
    expect(list).toHaveLength(1);
  });

  it('깨어날 때까지 다시 부르고, 기다리는 요청끼리 한 번만 부른다', async () => {
    const call = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', call);
    vi.stubGlobal('navigator', { onLine: true });
    trackRequest();
    const both = Promise.all([wakeServer('/flags'), wakeServer('/flags')]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(call).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await both).toEqual([true, true]);
    expect(call).toHaveBeenCalledTimes(3);
    expect(list).toHaveLength(0);
  });

  it('2분 가까이 걸려도 기다리고, 그동안 알림을 거두지 않는다', async () => {
    const start = Date.now();
    vi.stubGlobal('fetch', vi.fn(() => (Date.now() - start < 115_000 ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ ok: true }))));
    vi.stubGlobal('navigator', { onLine: true });
    trackRequest();
    const woke = wakeServer('/flags');
    await vi.advanceTimersByTimeAsync(110_000);
    expect(list).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await woke).toBe(true);
    expect(list).toHaveLength(0);
  });

  it('끝내 깨어나지 않거나 인터넷이 끊겼으면 포기한다', async () => {
    const call = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', call);
    vi.stubGlobal('navigator', { onLine: true });
    const slept = wakeServer('/flags');
    await vi.advanceTimersByTimeAsync(255_000);
    expect(await slept).toBe(false);
    call.mockClear();
    vi.stubGlobal('navigator', { onLine: false });
    expect(await wakeServer('/flags')).toBe(false);
    expect(call).not.toHaveBeenCalled();
  });
});
