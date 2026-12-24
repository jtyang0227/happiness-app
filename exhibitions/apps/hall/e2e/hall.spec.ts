import { expect, test, type Page } from '@playwright/test';

const NIGHT = 180_000;
/** 1941년 새벽 3시 40분에 해당하는 때. 낱말이 스무 개 남짓 놓여 있다 */
const DEEP_NIGHT = NIGHT * 9_900_000 + 110_000;

/** 오류 없이 열리고 옆으로 넘치지 않는지 본다 */
async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, '가로 넘침').toBe(0);
  expect(errors).toEqual([]);
}

for (const path of ['/', '/about/', '/rooms/star-night/', '/rooms/star-night/wall/', '/rooms/light-table/']) {
  test(`${path} 가 오류 없이 열린다`, async ({ page }) => {
    await open(page, path);
    await expect(page.locator('body')).toContainText(/\S/);
  });
}

test('목록에서 방으로 들어갔다가 돌아온다', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('link', { name: /별 헤는 밤/ }).first().click();
  await expect(page).toHaveURL(/\/rooms\/star-night\/$/);
  await page.getByRole('link', { name: '전시실로' }).click();
  await expect(page.getByRole('link', { name: /빛의 시간표/ }).first()).toBeVisible();
});

test('별을 헤면 낱말이 하나씩 놓인다', async ({ page }) => {
  await page.clock.setFixedTime(DEEP_NIGHT);
  await open(page, '/rooms/star-night/');
  const count = page.getByRole('button', { name: '별 하나 헤기' });
  await count.click();
  await count.click();
  await expect(page.locator('p[aria-live]')).toHaveText('별 하나에 사랑. 헤아린 별 2');
});

test('밤하늘 canvas에 별이 그려진다', async ({ page }) => {
  await page.clock.setFixedTime(DEEP_NIGHT);
  await open(page, '/rooms/star-night/');
  const bright = await page.locator('canvas').evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, Math.floor(el.height * 0.7));
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! > 150 && data[i + 1]! > 150) n++;
    return n;
  });
  expect(bright).toBeGreaterThan(50);
});

test('나란한 화면 세 대가 서로 연락하지 않고 같은 별을 센다', async ({ browser }) => {
  const words = await Promise.all([1, 2, 3].map(async (i) => {
    const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(DEEP_NIGHT);
    await open(page, `/rooms/star-night/wall/3-${i}/`);
    const labels = page.locator('span.font-serif');
    await expect(page.locator('span.font-serif[style*="translate"]').first()).toBeAttached();
    // 낱말마다 벽 전체에서의 자리: 제 화면에서의 자리에 앞 화면 너비를 더한다
    const found = await labels.evaluateAll((els, left) => els.map((el) => {
      const at = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec((el as HTMLElement).style.transform);
      return `${el.textContent} ${at ? `${Math.round(Number(at[1]) + left)},${Math.round(Number(at[2]))}` : '졌음'}`;
    }), (i - 1) * 960);
    await context.close();
    return found;
  }));
  expect(words[0]!.filter((w) => !w.endsWith('졌음')).length).toBeGreaterThan(5);
  expect(words[1]).toEqual(words[0]);
  expect(words[2]).toEqual(words[0]);
});
