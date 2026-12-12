import { describe, expect, it } from 'vitest';
import { GatheringNotificationService } from '../../src/gathering/gathering-notification.service.js';

// 여러 명에게 같은 알림 — 한 번에 쓰고, 실패하면 한 명씩 다시(예전 동작과 같은 결과)
function setup(opts: { failMany?: boolean; failMember?: bigint } = {}) {
  const many: any[][] = [];
  const single: any[] = [];
  const emitted: unknown[] = [];
  const table = {
    createMany: async ({ data }: { data: any[] }) => {
      if (opts.failMany) throw new Error('boom');
      many.push(data);
      return { count: data.length };
    },
    create: async ({ data }: { data: any }) => {
      if (opts.failMember != null && data.member_id === opts.failMember) throw new Error('row fail');
      single.push(data);
      return data;
    },
  };
  const prisma = { gathering_notifications: table, $transaction: async (fn: (tx: unknown) => Promise<void>) => fn({ gathering_notifications: table }) };
  const events = { emit: (m: unknown) => emitted.push(m) };
  const svc = new GatheringNotificationService(prisma as never, events as never);
  return { svc, many, single, emitted };
}

describe('GatheringNotificationService.notifyManySafe', () => {
  it('여러 명이면 한 번에 쓰고 사람마다 배지 신호', async () => {
    const t = setup();
    await t.svc.notifyManySafe([1n, 2, 3n], 7n, 'NEW_POST', '새 사진', 9);
    expect(t.many).toHaveLength(1);
    expect(t.many[0].map((r) => r.member_id)).toEqual([1n, 2n, 3n]);
    expect(t.many[0][0]).toMatchObject({ gathering_id: 7n, type: 'NEW_POST', message: '새 사진', related_post_id: 9n, is_read: false });
    expect(t.single).toHaveLength(0);
    expect(t.emitted).toEqual([1n, 2, 3n]);
  });

  it('아무도 없으면 쓰지 않는다', async () => {
    const t = setup();
    await t.svc.notifyManySafe([], 7n, 'X', 'm');
    expect(t.many).toHaveLength(0);
    expect(t.emitted).toHaveLength(0);
  });

  it('1000줄씩 나눠 쓴다', async () => {
    const t = setup();
    await t.svc.notifyManySafe(Array.from({ length: 2500 }, (_, i) => i + 1), 1, 'MONTHLY_DIGEST', 'm');
    expect(t.many.map((c) => c.length)).toEqual([1000, 1000, 500]);
    expect(t.emitted).toHaveLength(2500);
  });

  it('한 번에 쓰기가 실패하면 한 명씩 — 한 사람 실패가 다른 사람을 막지 않는다', async () => {
    const t = setup({ failMany: true, failMember: 2n });
    await t.svc.notifyManySafe([1n, 2n, 3n], 7n, 'NEW_POST', '새 사진');
    expect(t.single.map((r) => r.member_id)).toEqual([1n, 3n]);
    expect(t.emitted).toEqual([1n, 3n]);
  });
});
