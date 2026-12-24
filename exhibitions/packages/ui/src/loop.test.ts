import { describe, expect, it } from 'vitest';
import { cx } from './cx';
import { loopPhase, ramp } from './loop';

describe('loopPhase', () => {
  it('같은 시각이면 언제 켰든 같은 자리다', () => {
    expect(loopPhase(1_000_000, 96_000)).toBe(loopPhase(1_000_000 + 96_000 * 7, 96_000));
  });
  it('0 이상 1 미만이다', () => {
    for (const t of [0, 1, 95_999, 96_000, -1]) {
      expect(loopPhase(t, 96_000)).toBeGreaterThanOrEqual(0);
      expect(loopPhase(t, 96_000)).toBeLessThan(1);
    }
  });
});

describe('ramp', () => {
  it('구간 밖에서는 0과 1에 머문다', () => {
    expect(ramp(-1, 0, 1)).toBe(0);
    expect(ramp(0.5, 0, 1)).toBe(0.5);
    expect(ramp(2, 0, 1)).toBe(1);
  });
});

describe('cx', () => {
  it('비어 있는 이름을 뺀다', () => {
    expect(cx('a', false, undefined, 'b')).toBe('a b');
  });
});
