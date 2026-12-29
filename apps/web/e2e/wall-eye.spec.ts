import { expect, test } from '@playwright/test';

/** 첫 화면 벽의 "몸으로 만지기" — 카메라는 누를 때만 켜지고, 움직임만 손이 되어 벽에 전해진다. */
type Eye = Window & { asked: number; tracks: MediaStreamTrack[]; happyWall?: { hands: string; ready?: boolean } };

test('카메라 권한은 기존 화면에서 우리 주소만 물을 수 있다', async ({ request }) => {
  const rule = async (path: string) => (await request.get(path)).headers()['permissions-policy'];
  for (const path of ['/', '/explore', '/exhibitions/wall/prints']) expect(await rule(path)).toContain('camera=(self)');
  for (const path of ['/privacy', '/portfolio/someone/slideshow']) expect(await rule(path)).toContain('camera=()');
});

test('누르면 켜져 흔드는 손이 벽에 닿고, 끄면 카메라도 손도 남지 않는다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as Eye;
    w.asked = 0; w.tracks = [];
    navigator.mediaDevices.getUserMedia = async () => { // 어두운 방에서 밝은 손 하나가 좌우로 오간다
      w.asked++;
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const g = c.getContext('2d')!;
      const draw = () => {
        g.fillStyle = '#333'; g.fillRect(0, 0, 320, 180);
        g.fillStyle = '#eee'; g.beginPath(); g.arc(160 + 110 * Math.sin(performance.now() / 320), 90, 18, 0, 7); g.fill();
        requestAnimationFrame(draw);
      };
      draw();
      const s = c.captureStream(30);
      w.tracks.push(...s.getTracks());
      return s;
    };
  });
  await page.goto('/');
  const button = page.getByRole('button', { name: '몸으로 만지기', exact: true });
  await expect(button).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => (window as unknown as Eye).asked)).toBe(0); // 저절로 켜지지 않는다
  await button.click();
  await page.waitForFunction(() => /p-[12],/.test((window as unknown as Eye).happyWall?.hands ?? ''), null, { timeout: 20_000, polling: 50 });
  await expect(page.getByText('영상은 남기지 않아요').filter({ visible: true })).toHaveCount(1);
  await page.getByRole('button', { name: '몸으로 만지기 끄기' }).click();
  await expect(button).toBeVisible();
  await expect.poll(() => page.evaluate(() => /p-[12],/.test((window as unknown as Eye).happyWall?.hands ?? ''))).toBe(false);
  expect(await page.evaluate(() => (window as unknown as Eye).tracks.every(t => t.readyState === 'ended'))).toBe(true);
});

test('허락하지 않으면 까닭을 알려 주고 벽은 그대로다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.goto('/');
  const button = page.getByRole('button', { name: '몸으로 만지기', exact: true });
  await button.click({ timeout: 60_000 });
  await expect(page.getByText('카메라', { exact: false }).filter({ hasText: '허용' }).first()).toBeVisible();
  await expect(button).toBeVisible();
});

test.describe('휴대폰', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('손가락으로 만지는 기기에는 카메라 단추가 없다', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await expect(page.locator('.xw-next')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('button', { name: '몸으로 만지기', exact: true })).toHaveCount(0);
  });
});
