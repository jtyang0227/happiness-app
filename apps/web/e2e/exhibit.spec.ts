import { expect, test, type Page } from '@playwright/test';

const shown = (page: Page) => page.locator('img.ex-photo:not([aria-hidden="true"])');

/** 화면 오류와 CSP 위반이 하나라도 있으면 실패 */
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

test('작업을 고르고 시작 → 넘기기 → 멈춤 → 끝내기', async ({ page }) => {
  await page.goto('/exhibit/jt');
  await expect(page.getByRole('heading', { name: '정태' })).toBeVisible();
  await page.getByLabel('걸 사진').selectOption('5');
  await expect(page.getByText('여름, 사진 2장')).toBeVisible();
  await page.getByRole('button', { name: '전시 시작' }).click();

  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '이어서' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '전시 시작' })).toBeVisible();
});

test('주소만 열어도 바로 시작하고, 저절로 넘어가며, 깨진 사진은 건너뛴다', async ({ page }) => {
  await page.goto('/exhibit/jt?sec=3&caption=1&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  await expect(page.locator('.ex-caption')).toHaveText('사진 1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3', { timeout: 6000 });
});

test('비공개·남의 작업은 걸리지 않는다', async ({ page }) => {
  await page.goto('/exhibit/hidden?start=1');
  await expect(page.getByRole('status')).toHaveText('비공개 포트폴리오예요');
  await page.goto('/exhibit/jt?work=6&start=1');
  await expect(page.getByRole('status')).toHaveText('전시할 작가나 작업을 찾을 수 없어요');
});

test('API가 잠들어 있으면 기다렸다가 스스로 시작한다', async ({ page }) => {
  test.setTimeout(45000);
  await page.goto('/exhibit/asleep?start=1');
  await expect(page.getByRole('status')).toContainText('연결하고 있어요');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1', { timeout: 30000 });
});

test('BFF는 연락처를 내려 주지 않는다', async ({ request }) => {
  const body = await (await request.get('/api/bff/exhibit/jt')).text();
  expect(body).toContain('정태');
  expect(body).not.toMatch(/secret@|010-/);
});

test('기존 화면 — 깊은 주소·새로고침·정책 화면에 다녀오기', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
  await page.goto('/privacy');
  await page.getByRole('link', { name: '이용약관' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Happiness 이용약관');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Happiness 개인정보처리방침');
  await page.goBack();
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
});
