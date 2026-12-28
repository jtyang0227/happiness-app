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

for (const path of ['/', '/about/', '/rooms/star-night/', '/rooms/star-night/wall/', '/rooms/light-table/', '/rooms/two-horizons/', '/rooms/singing-sand/', '/rooms/echo-well/']) {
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

/** 두 지구 사이로 들어선 때 */
const BETWEEN = NIGHT * 9_900_000 + 92_000;

test('도시의 불빛을 모아 던지고, 단추로도 띄운다', async ({ page }) => {
  await page.clock.setFixedTime(BETWEEN);
  await open(page, '/rooms/two-horizons/');
  test.skip(!(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))), 'WebGL2가 없는 브라우저');
  await expect(page.locator('canvas')).toHaveCSS('opacity', '1');
  await expect(page.getByText('불빛을 모으고')).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height * 0.8);
  await page.mouse.down();
  const sent = page.getByText('띄운 불빛', { exact: false }).locator('span');
  const count = async () => Number(await sent.first().textContent());
  await expect.poll(count).toBeGreaterThan(5);
  await page.mouse.move(width / 2, height * 0.4, { steps: 6 });
  await page.mouse.up();
  const thrown = await count();
  await page.getByRole('button', { name: '불빛 띄우기' }).press('Enter');
  await expect.poll(count).toBe(thrown + 6);
  // 마지막 하늘에서 별이 된다
  await page.clock.setFixedTime(BETWEEN + 68_000);
  await expect(page.getByText(`띄운 불빛 ${thrown + 6}개는 별이 되었다`)).toBeVisible();
});

test('움직임 줄이기에서는 멈춘 장면을 고른다', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await open(page, '/rooms/two-horizons/');
  await expect(page.getByRole('button', { name: '불빛 띄우기' })).toHaveCount(0);
  await page.getByText('하나', { exact: true }).click();
  await expect(page.getByRole('radio', { name: '하나' })).toBeChecked();
  await context.close();
});

test('WebGL2가 없으면 그림으로 보여 준다', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await open(page, '/rooms/two-horizons/');
  await expect(page.locator('img')).toHaveAttribute('src', '/rooms/two-horizons/between.jpg');
  await page.getByText('멀리', { exact: true }).click();
  await expect(page.locator('img')).toHaveAttribute('src', '/rooms/two-horizons/far.jpg');
});

/** 그릴 수 있는 브라우저에서 방이 나타날 때까지 기다린다 */
async function drawn(page: Page) {
  const canvas = page.locator('canvas');
  const ready = await expect(canvas).toHaveCSS('opacity', '1', { timeout: 15_000 }).then(() => true, () => false);
  test.skip(!ready, '방을 그릴 수 없는 브라우저');
  return canvas;
}

test('비탈을 쓸면 모래가 무너지고, 소리를 켜면 몇 Hz로 우는지 보인다', async ({ page }) => {
  // 움직임 줄이기에서는 저절로 무너지지 않아, 울림이 손짓에서 왔는지 가릴 수 있다
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/rooms/singing-sand/');
  await drawn(page);
  await page.getByRole('button', { name: '소리 켜기' }).click();
  await expect(page.getByText('모래가 쉬고 있다')).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.35, height * 0.6);
  await page.mouse.down();
  await page.mouse.move(width * 0.6, height * 0.56, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByText(/(73|82|98)Hz로 울린다/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('비탈을 손으로 쓸어 보세요')).toHaveCount(0);
});

test('키보드로도 비탈을 쓴다', async ({ page }) => {
  await open(page, '/rooms/singing-sand/');
  await drawn(page);
  await page.getByRole('button', { name: '소리 켜기' }).press('Enter');
  await page.getByRole('button', { name: '비탈 쓸기' }).press('Enter');
  await expect(page.getByText(/Hz로 울린다/)).toBeVisible({ timeout: 15_000 });
});

test('모래를 그릴 수 없으면 그림으로 보여 준다', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await open(page, '/rooms/singing-sand/');
  await expect(page.locator('img')).toHaveAttribute('src', '/rooms/singing-sand/still.jpg');
  await expect(page.getByRole('button', { name: '비탈 쓸기' })).toHaveCount(0);
});

test('어둠을 두드리면 안내가 사라지고, 조용해지면 누군가 답한다', async ({ page }) => {
  await open(page, '/rooms/echo-well/');
  await drawn(page);
  const hint = page.getByText('어두운 곳을 두드려 보세요');
  await expect(hint).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.mouse.click(width * 0.4, height * 0.5);
  await expect(hint).toHaveCount(0);
  await page.getByRole('button', { name: '소리 켜기' }).click();
  await expect(page.getByRole('button', { name: '소리 끄기' })).toBeVisible();
  const clap = page.getByRole('button', { name: '손뼉 치기' });
  await clap.press('Enter');
  await clap.press('Enter');
  // 느린 브라우저에서는 손뼉 사이에 먼저 답이 오기도 해서 몇 번인지는 단위 시험(answer)에서 본다
  await expect(page.getByText(/^누군가 (한|두|세) 번 답했다$/)).toBeVisible({ timeout: 20_000 });
});

test('우물을 그릴 수 없으면 그림으로 보여 준다', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await open(page, '/rooms/echo-well/');
  await expect(page.locator('img')).toHaveAttribute('src', '/rooms/echo-well/still.jpg');
  await expect(page.getByRole('button', { name: '손뼉 치기' })).toHaveCount(0);
});
