import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToastItem } from '../toast';

describe('서버가 깨어나는 동안 알림', () => {
  let list: ToastItem[] = [];
  let off = () => {};
  let trackRequest: typeof import('../serverWake').trackRequest;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal('window', { location: { pathname: '/explore' } });
    const t = await import('../toast');
    t.resetToasts();
    off = t.subscribeToasts(l => { list = l; });
    ({ trackRequest } = await import('../serverWake'));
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
    window.location.pathname = '/';
    trackRequest();
    vi.advanceTimersByTime(7_000);
    expect(list).toHaveLength(0);
  });
});
