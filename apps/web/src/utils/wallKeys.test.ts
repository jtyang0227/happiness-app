import { describe, expect, it } from 'vitest';
import { playKeys, spotOf } from './wallKeys';

const key = (type: string, code: string, more = {}) => Object.assign(new Event(type), { code, ...more });

describe('자판으로 벽 만지기', () => {
  it('자판의 자리가 벽의 자리다', () => {
    const [q, p, z, m, one] = ['KeyQ', 'KeyP', 'KeyZ', 'KeyM', 'Digit1'].map(c => spotOf(c)!);
    expect(q.x).toBeLessThan(.15);
    expect(p.x).toBeGreaterThan(.75);
    expect(m.x).toBeGreaterThan(z.x);
    expect(one.y).toBeLessThan(q.y);
    expect(q.y).toBeLessThan(z.y);
  });

  it('모두 벽 안에 있고 서로 겹치지 않는다', () => {
    const all = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].join('').split('')
      .map(c => spotOf(/\d/.test(c) ? `Digit${c}` : `Key${c}`)!);
    all.forEach(s => { expect(s.x).toBeGreaterThan(.03); expect(s.x).toBeLessThan(.97); expect(s.y).toBeGreaterThan(.1); expect(s.y).toBeLessThan(.9); });
    expect(new Set(all.map(s => s.id)).size).toBe(all.length);
    expect(new Set(all.map(s => `${s.x.toFixed(3)},${s.y.toFixed(3)}`)).size).toBe(all.length);
  });

  it('누르면 손이 닿고 떼면 떨어진다 — 여럿이 함께여도', () => {
    const from = new EventTarget();
    const log: string[] = [];
    const stop = playKeys((id, at) => log.push(at ? `+${id}` : `-${id}`), from);
    const [f, j] = [spotOf('KeyF')!.id, spotOf('KeyJ')!.id];
    from.dispatchEvent(key('keydown', 'KeyF'));
    from.dispatchEvent(key('keydown', 'KeyF', { repeat: true }));
    from.dispatchEvent(key('keydown', 'KeyJ'));
    from.dispatchEvent(key('keyup', 'KeyF'));
    expect(log).toEqual([`+${f}`, `+${j}`, `-${f}`]);
    from.dispatchEvent(new Event('blur'));
    expect(log.at(-1)).toBe(`-${j}`);
    stop();
    from.dispatchEvent(key('keydown', 'KeyF'));
    expect(log).toHaveLength(4);
  });

  it('브라우저 단축키와 다른 글쇠는 건드리지 않는다', () => {
    const from = new EventTarget();
    const log: number[] = [];
    playKeys(id => log.push(id), from);
    from.dispatchEvent(key('keydown', 'KeyR', { ctrlKey: true }));
    from.dispatchEvent(key('keydown', 'KeyL', { metaKey: true }));
    from.dispatchEvent(key('keydown', 'Tab'));
    from.dispatchEvent(key('keydown', 'Space'));
    from.dispatchEvent(key('keydown', 'Slash'));
    expect(log).toEqual([]);
  });
});
