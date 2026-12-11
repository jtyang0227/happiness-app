import { confirmDialog, resolveConfirm, subscribeConfirm, resetConfirm, toConfirmOptions } from '../confirm';

describe('confirmDialog', () => {
  beforeEach(() => resetConfirm());

  it('답한 값으로 끝나고, 겹친 확인창은 차례로 보여 준다', async () => {
    const seen: (string | null)[] = [];
    const off = subscribeConfirm(c => seen.push(c?.title ?? null));
    const first = confirmDialog({ title: '첫째', danger: true });
    const second = confirmDialog('둘째');
    expect(seen).toEqual([null, '첫째']);

    resolveConfirm(1, true);
    await expect(first).resolves.toBe(true);
    expect(seen[seen.length - 1]).toBe('둘째');

    resolveConfirm(2, false);
    await expect(second).resolves.toBe(false);
    expect(seen[seen.length - 1]).toBe(null);
    off();
  });

  it('지금 보이지 않는 id나 이미 답한 id는 무시한다', async () => {
    const p = confirmDialog('하나');
    resolveConfirm(99, true);
    resolveConfirm(1, false);
    resolveConfirm(1, true);
    await expect(p).resolves.toBe(false);
  });

  it('문자열은 첫 줄을 제목, 나머지를 본문으로 나눈다', () => {
    expect(toConfirmOptions('지울까요?')).toEqual({ title: '지울까요?' });
    expect(toConfirmOptions('지울까요?\n되돌릴 수 없어요.')).toEqual({ title: '지울까요?', message: '되돌릴 수 없어요.' });
    expect(toConfirmOptions({ title: 'a', danger: true })).toEqual({ title: 'a', danger: true });
  });
});
