import { describe, expect, it, vi } from 'vitest';
import { EventBus, MAX_STREAMS_PER_MEMBER } from '../../src/events/event-bus.service.js';

describe('EventBus', () => {
  it('구독한 회원에게만 보내고, 해제하면 구독 수가 0이 된다', () => {
    const bus = new EventBus();
    const a = vi.fn(); const b = vi.fn();
    const offA = bus.subscribe(1, a, () => {});
    const offB = bus.subscribe(2, b, () => {});
    bus.emit([1n], { event: 'badge', data: { kind: 'meet' } });
    expect(a).toHaveBeenCalledWith({ event: 'badge', data: { kind: 'meet' } });
    expect(b).not.toHaveBeenCalled();
    offA(); offB(); offA();
    expect(bus.subscriberCount()).toBe(0);
  });

  it(`회원당 ${MAX_STREAMS_PER_MEMBER}개를 넘으면 가장 오래된 연결을 닫는다`, () => {
    const bus = new EventBus();
    const closes = Array.from({ length: MAX_STREAMS_PER_MEMBER + 1 }, () => vi.fn());
    const offs = closes.map((c) => bus.subscribe(7, () => {}, c));
    expect(closes[0]).toHaveBeenCalledOnce();
    expect(closes.slice(1).every((c) => c.mock.calls.length === 0)).toBe(true);
    expect(bus.subscriberCount(7)).toBe(MAX_STREAMS_PER_MEMBER);
    offs[0](); // 닫힌 연결의 해제는 다른 구독에 영향 없음
    expect(bus.subscriberCount(7)).toBe(MAX_STREAMS_PER_MEMBER);
  });

  it('한 구독자가 던져도 다른 구독자에게는 간다', () => {
    const bus = new EventBus();
    const ok = vi.fn();
    bus.subscribe(3, () => { throw new Error('x'); }, () => {});
    bus.subscribe(3, ok, () => {});
    bus.emit(3, { event: 'ready', data: {} });
    expect(ok).toHaveBeenCalledOnce();
  });
});
