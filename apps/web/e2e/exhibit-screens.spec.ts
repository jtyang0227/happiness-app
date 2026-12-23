import { expect, test, type Page } from '@playwright/test';

/** 전시 모드 2차 — 시간표, 기기 저장, 같이 넘기기 (PLANNING_exhibit-screens.md) */
const shown = (page: Page) => page.locator('.ex-layer:not([aria-hidden="true"]) img.ex-photo');
const saved = (page: Page) => page.evaluate(async () => (await caches.has('happiness-exhibit-v1')) && (await (await caches.open('happiness-exhibit-v1')).keys()).length);

test.use({ timezoneId: 'Asia/Seoul' });

test('시간표 — 시간이 되면 작업이 바뀌고, 쉬는 시간엔 꺼진다', async ({ page }) => {
  // 서버 시계를 수요일 17:59:54로 — 화면은 서버 시계를 따른다
  const from = Date.now();
  const start = Date.parse('2026-12-23T17:59:54+09:00');
  await page.route('**/api/bff/health', (r) => r.fulfill({ json: { now: start + Date.now() - from } }));
  await page.goto('/exhibit/jt?sec=600&plan=3-0900-1800-off.3-1800-2200-5&start=1');
  await expect(page.getByLabel('쉬는 시간')).toBeVisible();
  await expect(shown(page)).toHaveCount(0);
  await expect(shown(page)).toHaveAttribute('alt', '사진 3', { timeout: 12000 });
});

test('시간표를 화면에서 만들고, 만든 주소가 그대로 돈다', async ({ page }) => {
  await page.goto('/exhibit/jt');
  await expect(page.getByRole('button', { name: '전시 시작' })).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('button', { name: '시간 추가' }).click();
  const row = page.getByRole('group', { name: '시간표 1' });
  for (const d of ['토', '일']) await row.getByLabel(d, { exact: true }).check();
  await row.getByLabel('시작').fill('00:00');
  await row.getByLabel('끝').fill('00:00');
  await expect(row.getByText('24시간 걸려요')).toBeVisible();
  await row.getByLabel('이 시간에 걸 것').selectOption('5');
  await page.getByRole('button', { name: '전시 시작' }).click();
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  expect(new URL(page.url()).searchParams.get('plan')).toBe('1234567-0000-0000-5');
});

test('인터넷이 끊겨도 돌고, 끊긴 채 다시 켜도 마지막 전시가 나온다', async ({ page, context }) => {
  await page.goto('/exhibit/jt?work=5&sec=3&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.mouse.move(100, 100);
  await expect(page.getByText('사진 2장 저장됨')).toBeAttached();
  await page.evaluate(() => navigator.serviceWorker.ready);

  await context.setOffline(true);
  await expect(shown(page)).toHaveAttribute('alt', '사진 4', { timeout: 8000 });
  await expect(shown(page)).toHaveAttribute('alt', '사진 3', { timeout: 8000 });
  await page.goto('/exhibit/jt?work=5&sec=3&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await expect(shown(page)).toHaveAttribute('src', /^blob:/);
  await expect(shown(page)).toHaveAttribute('alt', '사진 4', { timeout: 8000 });
});

test('준비 화면만 보면 저장하지 않고, 비공개로 바뀌면 저장한 것을 지운다', async ({ page }) => {
  await page.goto('/exhibit/jt');
  await expect(page.getByRole('button', { name: '전시 시작' })).toBeVisible();
  expect(await saved(page)).toBeFalsy();
  await page.goto('/exhibit/jt?start=1');
  await expect.poll(() => saved(page)).toBeGreaterThan(4);
  await page.route('**/api/bff/exhibit/**', (r) => r.fulfill({ status: 403, json: { reason: 'private' } }));
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('비공개 포트폴리오예요');
  await expect.poll(() => saved(page)).toBe(false);
});

test('같이 넘기기 — 늦게 켠 화면도 같은 사진이고, 함께 넘어간다', async ({ context }) => {
  const url = '/exhibit/jt?work=5&sec=5&sync=1&start=1';
  const [a, b] = [await context.newPage(), await context.newPage()];
  await a.goto(url);
  await expect(shown(a)).toHaveCount(1);
  await a.waitForTimeout(2300);
  await b.goto(url);
  await expect(shown(b)).toHaveCount(1);
  const alt = (p: Page) => shown(p).getAttribute('alt');
  const seen = new Set<string | null>();
  for (let i = 0; i < 3; i += 1) {
    // 차례 한가운데에서 견준다
    await a.waitForTimeout(5000 - ((Date.now() + 2500) % 5000));
    const now = await alt(a);
    expect(await alt(b)).toBe(now);
    seen.add(now);
  }
  expect(seen.size).toBe(2);
});
