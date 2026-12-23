import { expect, test, type Page } from '@playwright/test';

/** 전시 모드 4차 — 방향이 다른 사진 두 장씩, 이름 장, 흰 벽, 움직일 때 앞 장이 비치지 않는지 */
const shown = (page: Page) => page.locator('.ex-layer:not([aria-hidden="true"]) img.ex-photo');
const alts = (page: Page) => shown(page).evaluateAll((imgs) => imgs.map((img) => (img as HTMLImageElement).alt));

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

test('가로 화면에서는 세로 사진을 두 장씩 나란히 건다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/exhibit/mix?sec=600&pair=1&caption=1&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 11');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => alts(page)).toEqual(['사진 12', '사진 14']);
  await expect(page.locator('.ex-caption span')).toHaveText('사진 12 · 사진 14');
  const boxes = await shown(page).evaluateAll((imgs) => imgs.map((img) => img.getBoundingClientRect().toJSON()));
  expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].left);           // 겹치지 않고
  expect(boxes[0].left).toBeGreaterThanOrEqual(0);
  expect(boxes[1].right).toBeLessThanOrEqual(1280);                    // 화면 밖으로 나가지 않는다
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => alts(page)).toEqual(['사진 13']);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => alts(page)).toEqual(['사진 15']);             // 짝이 없는 세로 사진은 혼자
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => alts(page)).toEqual(['사진 11']);
});

test('세로 화면에서는 가로 사진을 위아래로 건다', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 1280 });
  await page.goto('/exhibit/mix?sec=600&pair=1&start=1');
  await expect.poll(() => alts(page)).toEqual(['사진 11', '사진 13']);
  const boxes = await shown(page).evaluateAll((imgs) => imgs.map((img) => img.getBoundingClientRect().toJSON()));
  expect(boxes[0].bottom).toBeLessThanOrEqual(boxes[1].top);
  expect(boxes[1].bottom).toBeLessThanOrEqual(1280);
});

test('두 장씩을 고르지 않으면 한 장씩 건다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/exhibit/mix?sec=600&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 11');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => alts(page)).toEqual(['사진 12']);
});

test('이름 장은 한 바퀴에 한 번, 맨 앞에 나온다', async ({ page }) => {
  await page.goto('/exhibit/jt?work=5&sec=600&intro=1&caption=1&start=1');
  const intro = page.locator('.ex-layer:not([aria-hidden="true"]) .ex-intro');
  await expect(intro.locator('p')).toHaveText('정태');
  await expect(intro.locator('small')).toHaveText('여름');
  await expect(page.locator('.ex-caption')).toHaveCount(0);            // 이름 장에는 설명판을 겹치지 않는다
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
  await page.keyboard.press('ArrowRight');
  await expect(intro).toBeVisible();
});

test('흰 벽 — 밝은 바탕에 여백을 두고, 설명판은 사진 아래에 놓인다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/exhibit/jt?sec=600&wall=white&caption=1&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  const bg = await page.locator('.ex-stage').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(245, 245, 245)');
  const photo = await shown(page).evaluate((img) => img.getBoundingClientRect().toJSON());
  const label = await page.locator('.ex-caption').evaluate((el) => el.getBoundingClientRect().toJSON());
  expect(photo.left).toBeGreaterThanOrEqual(16);
  expect(photo.top).toBeGreaterThanOrEqual(16);
  expect(label.top).toBeGreaterThanOrEqual(photo.bottom);              // 글자가 사진을 덮지 않는다
  expect(await page.locator('.ex-caption').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(17, 17, 17)');
});

test('천천히 움직이는 사진이 작아져도 앞 장이 가장자리로 비치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/exhibit/jt?sec=600&move=1&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
  // 판이 화면을 다 덮고 불투명해지면, 그 아래에 남은 앞 장은 어디에서도 보이지 않는다
  const top = page.locator('.ex-layer:not([aria-hidden="true"])');
  await expect.poll(() => top.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  const box = await top.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect([box.left, box.top, box.width, box.height]).toEqual([0, 0, 1200, 800]);
  expect(await top.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(10, 10, 10)');
  expect(await page.locator('.ex-layer').last().evaluate((el) => el.getAttribute('aria-hidden'))).not.toBe('true');   // 지금 장이 맨 위
});

test('준비 화면에서 고른 두 장씩·흰 벽·이름 장이 주소에 담기고, TV에 거는 법을 펼쳐 볼 수 있다', async ({ page }) => {
  await page.goto('/exhibit/mix');
  await page.getByText('TV에 거는 법').click();
  await expect(page.getByText('화면 보호기와 절전을 꺼 주세요')).toBeVisible();
  for (const [group, pick] of [['화면과 방향이 다른 사진', '두 장씩'], ['벽', '흰 벽'], ['이름 장 (한 바퀴에 한 번)', '넣기']]) {
    await page.getByRole('group', { name: group, exact: true }).getByLabel(pick, { exact: true }).check();
  }
  await page.getByRole('button', { name: '전시 시작' }).click();
  await expect(page.locator('.ex-stage')).toHaveClass(/ex-white/);
  await expect(page.locator('.ex-intro p')).toHaveText('서윤');
  const query = new URL(page.url()).searchParams;
  expect([query.get('pair'), query.get('wall'), query.get('intro')]).toEqual(['1', 'white', '1']);
});
