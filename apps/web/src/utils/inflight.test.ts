import { describe, expect, it, vi } from 'vitest';
import { shareInflight } from './inflight';

describe('shareInflight', () => {
  it('가는 중인 같은 요청은 한 번만 보낸다', async () => {
    const run = vi.fn(() => new Promise<number>(r => setTimeout(() => r(3), 5)));
    const [a, b, c] = await Promise.all([shareInflight('k', run), shareInflight('k', run), shareInflight('k', run)]);
    expect([a, b, c]).toEqual([3, 3, 3]);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('끝난 뒤에 부르면 새로 보낸다(캐시가 아니다)', async () => {
    const run = vi.fn(async () => 1);
    await shareInflight('k2', run);
    await shareInflight('k2', run);
    expect(run).toHaveBeenCalledTimes(2);
  });
  it('키가 다르면 따로 보낸다', async () => {
    const run = vi.fn(async () => 1);
    await Promise.all([shareInflight('a', run), shareInflight('b', run)]);
    expect(run).toHaveBeenCalledTimes(2);
  });
  it('실패도 같이 받고, 다음 호출은 다시 시도한다', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(2);
    const both = await Promise.allSettled([shareInflight('e', run), shareInflight('e', run)]);
    expect(both.map(r => r.status)).toEqual(['rejected', 'rejected']);
    expect(await shareInflight('e', run)).toBe(2);
  });
  it('배열은 받는 쪽마다 따로(한쪽이 정렬해도 다른 쪽은 그대로)', async () => {
    const run = async () => [3, 1, 2];
    const [x, y] = await Promise.all([shareInflight('arr', run), shareInflight('arr', run)]);
    x.sort();
    expect(y).toEqual([3, 1, 2]);
  });
});
