import { expect, test, type Page } from '@playwright/test';

/** 베스트 포토 순위 — 받아 둔 달은 바로 보이고, 뒤에서 새로 받는다(SWR) */
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const item = (month: string, votes: number) => ({
  rank: 1, photoId: 1, imageUrl: 'http://localhost:4010/img/navy', caption: null, votes, gatheringId: 3,
  gatheringTitle: `${month}월 출사`, gatheringStartDateTime: '2026-11-01T10:00:00', memberId: 7, memberName: '정태', memberAvatarUrl: null,
});

/** 순위 오류 문구. Next가 넣는 빈 안내 요소도 role=alert라 글로 찾는다 */
const failure = (page: Page) => page.getByText('순위를 불러오지 못했어요.');

/** 물어본 달을 차례로 적고, 답은 시험이 정한다 */
async function ranking(page: Page, answer: (month: string, nth: number) => Promise<number | 'down'>) {
  const asked: string[] = [];
  await page.route('**/api/gatherings/best/ranking*', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const month = new URL(route.request().url()).searchParams.get('month') ?? 'all';
    asked.push(month);
    const votes = await answer(month, asked.filter((m) => m === month).length);
    if (votes === 'down') return route.fulfill({ status: 502, headers: cors, body: '' });
    return route.fulfill({ json: { year: 2026, month: Number(month) || null, items: [item(month, votes)] }, headers: cors });
  });
  return asked;
}

test('봤던 달로 돌아오면 기다리지 않고 보이고, 새 표 수로 바뀐다', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  const asked = await ranking(page, async (month, nth) => {
    if (month === '11' && nth > 1) { await held; return 9; }
    return 5;
  });
  await page.goto('/gatherings/best?year=2026&month=11');
  await expect(page.getByText('11월 출사')).toBeVisible();
  await page.getByRole('tab', { name: '10월' }).click();
  await expect(page.getByText('10월 출사')).toBeVisible();
  await page.waitForTimeout(2100);   // SWR은 2초 안의 같은 요청을 하나로 합친다

  await page.getByRole('tab', { name: '11월' }).click();
  await expect(page.getByText('5표')).toBeVisible();
  await expect.poll(() => asked).toEqual(['11', '10', '11']);
  await expect(page.getByText('11월 출사')).toBeVisible();   // 새 답은 아직 오지 않았다
  release();
  await expect(page.getByText('9표')).toBeVisible();
});

test('새로 받다가 실패해도 보던 목록이 남는다', async ({ page }) => {
  const asked = await ranking(page, async (month, nth) => (month === '11' && nth > 1 ? 'down' : 5));
  await page.goto('/gatherings/best?year=2026&month=11');
  await expect(page.getByText('11월 출사')).toBeVisible();
  await page.getByRole('tab', { name: '10월' }).click();
  await expect(page.getByText('10월 출사')).toBeVisible();
  await page.waitForTimeout(2100);
  const failed = page.waitForResponse((r) => r.status() === 502);
  await page.getByRole('tab', { name: '11월' }).click();
  await failed;
  await expect(page.getByText('11월 출사')).toBeVisible();
  await expect(failure(page)).toHaveCount(0);
  expect(asked.slice(0, 3)).toEqual(['11', '10', '11']);
});

test('처음부터 실패하면 알리고, 다시 물어 되면 목록으로 바뀐다', async ({ page }) => {
  await ranking(page, async (_, nth) => (nth === 1 ? 'down' : 5));
  await page.goto('/gatherings/best?year=2026&month=11');
  await expect(failure(page)).toBeVisible();
  await expect(page.getByText('11월 출사')).toBeVisible({ timeout: 20_000 });
  await expect(failure(page)).toHaveCount(0);
});
