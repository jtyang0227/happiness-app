import { expect, test, type Page } from '@playwright/test';

/** 전시 모드 5차 — 여러 작업 이어 걸기, 이 기기 재생 기록, 휴대폰 흰 벽에서 QR과 사진이 닿지 않는지 */
const shown = (page: Page) => page.locator('.ex-layer:not([aria-hidden="true"]) img.ex-photo');
const intro = (page: Page) => page.locator('.ex-layer:not([aria-hidden="true"]) .ex-intro');

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

test('작업 두 개를 고른 차례대로 잇고, 작업마다 이름 장이 선다', async ({ page }) => {
  await page.goto('/exhibit/jt?work=5,8&sec=600&intro=1&caption=1&start=1');
  await expect(intro(page).locator('p')).toHaveText('여름');           // 여러 작업이면 작업 제목이 크게
  await expect(intro(page).locator('small')).toHaveText('정태');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
  await expect(page.locator('.ex-caption small')).toHaveText('정태, 여름');
  await page.keyboard.press('ArrowRight');
  await expect(intro(page).locator('p')).toHaveText('겨울');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');           // 사진 4는 '여름'에서 이미 나왔다
  await expect(page.locator('.ex-caption small')).toHaveText('정태, 겨울');
  await page.keyboard.press('ArrowRight');
  await expect(intro(page).locator('p')).toHaveText('여름');           // 한 바퀴
});

test('고른 차례가 곧 거는 차례다', async ({ page }) => {
  await page.goto('/exhibit/jt?work=8,5&sec=600&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
});

test('지워진 작업은 빼고 나머지를 건다', async ({ page }) => {
  await page.goto('/exhibit/jt?work=99,5&sec=600&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
});

test('준비 화면에서 이어 걸 작업을 더하고 뺀다', async ({ page }) => {
  await page.goto('/exhibit/jt');
  await expect(page.getByRole('button', { name: '이어서 걸 작업 추가' })).toHaveCount(0);   // '모든 사진'일 때는 없다
  await page.getByLabel('걸 사진').selectOption('5');
  await expect(page.getByText('여름, 사진 2장')).toBeVisible();
  await page.getByRole('button', { name: '이어서 걸 작업 추가' }).click();
  await expect(page.getByText('여름 · 겨울, 사진 3장')).toBeVisible();
  await expect(page.getByRole('button', { name: '이어서 걸 작업 추가' })).toHaveCount(0);   // 더 고를 작업이 없다
  await expect(page.getByLabel('걸 사진').locator('option')).toHaveText(['모든 사진', '여름 (2장)']);   // 다른 줄이 고른 작업은 안 나온다
  await page.getByRole('button', { name: '이어서 걸 작업 2 빼기' }).click();
  await expect(page.getByText('여름, 사진 2장')).toBeVisible();
});

test('전시를 틀면 이 기기에 재생 기록이 남고, 두 번 눌러 지운다', async ({ page }) => {
  await page.goto('/exhibit/jt?sec=600&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');           // 사진 2는 깨져서 건너뛴다
  await page.keyboard.press('Escape');
  const log = page.locator('details', { hasText: '이 기기 재생 기록' });
  await log.locator('summary').click();
  await expect(log.locator('.ex-log li')).toHaveCount(1);
  await expect(log.locator('.ex-log li')).toContainText('장면 2번');
  await expect(log.locator('.ex-missed')).toHaveText('뜨지 않은 사진 1장: 사진 2');
  await log.getByRole('button', { name: '기록 지우기' }).click();
  await expect(log.locator('.ex-log li')).toHaveCount(1);              // 한 번으로는 안 지워진다
  await log.getByRole('button', { name: '한 번 더 누르면 지워요' }).click();
  await expect(log).toContainText('아직 기록이 없어요');
});

test('휴대폰 흰 벽에서는 사진이 QR 아래에서 시작한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const top = (selector: string) => page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().toJSON());
  await page.goto('/exhibit/jt?work=5&sec=600&wall=white&qr=1&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  expect((await top('.ex-inner')).top).toBeGreaterThan((await top('.ex-qr')).bottom);
  await page.goto('/exhibit/jt?work=5&sec=600&qr=1&start=1');         // 검은 벽은 예전처럼 화면 가득
  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  expect((await top('.ex-inner')).top).toBe(0);
});
