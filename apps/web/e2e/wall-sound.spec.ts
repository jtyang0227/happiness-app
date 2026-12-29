import { expect, test } from '@playwright/test';

/** 벽의 소리는 단추를 눌렀을 때만 난다. */
test('소리 단추를 켜 둔 동안만 아이폰의 무음 설정과 상관없이 들리게 한다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }));
  const session = () => page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type);
  await page.goto('/exhibitions/wall/strings');
  await expect(page.getByRole('button', { name: '소리 켜기' })).toBeVisible({ timeout: 60_000 });
  expect(await session()).toBe('auto');
  await page.getByRole('button', { name: '소리 켜기' }).click();
  expect(await session()).toBe('playback');
  await page.getByRole('button', { name: '소리 끄기' }).click();
  expect(await session()).toBe('auto');
});

test('전화가 온 것처럼 소리가 끊겨도 벽을 누르면 이어진다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    window.AudioContext = class extends window.AudioContext {
      constructor() { super(); Object.assign(window, { wallAudio: this }); }
    };
  });
  const audio = () => page.evaluate(() => (window as unknown as { wallAudio: AudioContext }).wallAudio.state);
  await page.goto('/exhibitions/wall/strings');
  await page.getByRole('button', { name: '소리 켜기' }).click({ timeout: 60_000 });
  await expect.poll(audio).toBe('running');
  await page.evaluate(() => (window as unknown as { wallAudio: AudioContext }).wallAudio.suspend());
  expect(await audio()).toBe('suspended');
  await page.locator('.xw-box').click();
  await expect.poll(audio).toBe('running');
});
