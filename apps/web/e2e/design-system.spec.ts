import { expect, test } from '@playwright/test';

/** 디자인 시스템 견본 — 앱 컴포넌트가 App Router 화면에서도 그대로 움직인다 */
test.beforeEach(async ({ page }) => {
  await page.goto('/design-system');
});

test('검색에 걸리지 않고, 390px에서도 옆으로 넘치지 않는다', async ({ page }) => {
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('오류 문구가 입력란과 이어지고 초점이 간다', async ({ page }) => {
  await page.getByRole('button', { name: '비워 두고 확인해 보기' }).click();
  const input = page.getByLabel('이름');
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveAccessibleDescription('이름을 적어 주세요');
});

test('고르기는 화살표 키로 바뀐다', async ({ page }) => {
  await page.getByRole('radio', { name: '목록' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: '주' })).toBeChecked();
});

test('확인을 누르면 알림이 뜨고, 시트는 Esc로 닫혀 누른 버튼으로 돌아간다', async ({ page }) => {
  await page.getByRole('button', { name: '확인 묻기' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '삭제' }).click();
  await expect(page.getByText('보드를 삭제했어요')).toBeVisible();
  const open = page.getByRole('button', { name: '시트 열기' });
  await open.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(open).toBeFocused();
});
