import { expect, test, type Page } from '@playwright/test';
import { shuffleByDay } from '../src/exhibit/order';

/** 전시 모드 3차 — 순서 섞기, 천천히 움직이기, 작가 페이지 QR, 설명판, 둘러보기에서 들어오는 길 */
const shown = (page: Page) => page.locator('.ex-layer:not([aria-hidden="true"]) img.ex-photo');

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

test('준비 화면에서 고른 섞기·움직임·QR·설명판이 주소에 담기고 그대로 걸린다', async ({ page }) => {
  await page.goto('/exhibit/jt?work=5');
  for (const [group, pick] of [['순서', '섞어서'], ['사진 움직임', '천천히'], ['제목과 작가 이름', '보이기'], ['작가 페이지 QR', '보이기']]) {
    await page.getByRole('group', { name: group, exact: true }).getByLabel(pick, { exact: true }).check();
  }
  await page.getByRole('button', { name: '전시 시작' }).click();

  await expect(page.locator('.ex-inner')).toHaveClass(/ex-move/);
  await expect(page.locator('.ex-caption small')).toHaveText('정태, 여름');
  const qr = page.getByRole('img', { name: '작가 페이지로 가는 QR 코드' });
  await expect(qr).toBeVisible();
  expect(await qr.getAttribute('viewBox')).toMatch(/^0 0 (3[3-9]|4\d) /);   // 주소가 담긴 크기(25칸 이상 + 여백 8칸)
  await expect(page.getByText('작가 페이지', { exact: true })).toBeVisible();
  const query = new URL(page.url()).searchParams;
  expect([query.get('order'), query.get('move'), query.get('qr'), query.get('caption')]).toEqual(['shuffle', '1', '1', '1']);
});

test('섞은 순서는 날짜로 정해져서 화면마다 같다', async ({ page }) => {
  await page.goto('/exhibit/jt?sec=600&order=shuffle&start=1');
  const day = await page.evaluate(() => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); });
  const order = shuffleByDay([1, 2, 3, 4].map((id) => ({ id })), day).map((p) => p.id).filter((id) => id !== 2);   // 2번은 깨진 사진
  for (const id of [...order, order[0]]) {
    await expect(shown(page)).toHaveAttribute('alt', `사진 ${id}`);
    await page.keyboard.press('ArrowRight');
  }
});

test('고르지 않으면 사진 위에 아무것도 없다', async ({ page }) => {
  await page.goto('/exhibit/jt?start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  await expect(page.locator('.ex-inner')).not.toHaveClass(/ex-move/);
  await expect(page.locator('.ex-qr, .ex-caption, .ex-intro')).toHaveCount(0);
  await expect(page.locator('.ex-stage')).not.toHaveClass(/ex-white/);
});

test('둘러보기 › 전시의 작가 전시에서 전시 모드로 간다', async ({ page }) => {
  await page.goto('/explore?tab=exhibitions');
  await page.getByRole('link', { name: '여름 전시 모드로 보기' }).click();
  await expect(page).toHaveURL(/\/exhibit\/jt\?work=5$/);
  await expect(page.getByText('여름, 사진 2장')).toBeVisible();
});
