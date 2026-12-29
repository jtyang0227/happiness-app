import { type CDPSession, expect, type Page, test } from '@playwright/test';

/** 첫 화면 벽의 "기울여 만지기" — 휴대폰을 기울인 쪽으로 구슬이 구르고, 멈추면 사진만 남는다. */
type Wall = Window & { happyWall?: { hands: string } };
const NAME = '기울여 만지기';
const held = (page: Page) => page.evaluate(() => /p-3,/.test((window as unknown as Wall).happyWall?.hands ?? ''));

test.describe('휴대폰', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['accelerometer', 'gyroscope'] });
  const lean = (cdp: CDPSession, beta: number, gamma: number) => cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta, gamma });

  test('기울이면 구슬이 굴러 벽을 만지고, 멈추거나 끄면 아무것도 남지 않는다', async ({ page, context }) => {
    test.setTimeout(120_000);
    const cdp = await context.newCDPSession(page);
    await page.goto('/');
    const button = page.getByRole('button', { name: NAME, exact: true });
    await expect(button).toBeVisible({ timeout: 60_000 });
    expect(await page.locator('[data-marble]').count()).toBe(0); // 켜기 전에는 벽에 아무것도 없다
    await lean(cdp, 45, 0);
    await button.click();
    await expect(page.getByText('휴대폰을 기울이면 구슬이 굴러가요').filter({ visible: true })).toHaveCount(1);
    expect(await held(page)).toBe(false); // 비스듬히 들고만 있으면 구르지 않는다

    await lean(cdp, 45, 24);
    await page.waitForFunction(() => {
      const at = /p-3,([\d.]+)/.exec((window as unknown as Wall).happyWall?.hands ?? '');
      return at && Number(at[1]) > 0.7;
    }, null, { timeout: 20_000, polling: 50 });
    await expect(page.locator('[data-marble]')).toHaveCSS('opacity', '1');
    // 오른쪽 끝에 닿아 멈추면 손도 구슬도 사라진다
    await expect.poll(() => held(page), { timeout: 20_000 }).toBe(false);
    await expect(page.locator('[data-marble]')).toHaveCSS('opacity', '0');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.getByRole('button', { name: `${NAME} 끄기` }).click();
    await expect(button).toBeVisible();
    await expect(page.locator('[data-marble]')).toHaveCount(0);
    await lean(cdp, 45, -24);
    await page.waitForTimeout(600);
    expect(await held(page)).toBe(false);
  });

  test('허용하지 않으면 까닭을 알려 주고 벽은 그대로다', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => { // 아이폰처럼 누른 자리에서 허용을 묻는 기기
      (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission = async () => 'denied';
    });
    await page.goto('/');
    const button = page.getByRole('button', { name: NAME, exact: true });
    await button.click({ timeout: 60_000 });
    await expect(page.getByText('기울기를 읽도록 허용해야')).toBeVisible();
    await expect(button).toBeVisible();
  });
});

test('PC에는 기울이기 단추가 없다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: '몸으로 만지기', exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: NAME })).toHaveCount(0);
});
