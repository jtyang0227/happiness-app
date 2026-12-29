import { expect, test, type Page } from '@playwright/test';

/** 첫 화면 벽을 자판으로 만지기 — 글쇠의 자리가 곧 벽의 자리다. */
type Wall = Window & { happyWall?: { hands: string } };
const hands = (page: Page) => page.evaluate(() => (window as unknown as Wall).happyWall?.hands ?? '');
const where = async (page: Page) => (await hands(page)).split(';').filter(Boolean).map(h => h.split(',').slice(1, 4).map(Number));

test('글쇠를 누르면 그 자리에 손이 닿고, 떼면 사라진다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/exhibitions/wall/strings');
  await expect(page.getByText('자판을 쳐 보세요').filter({ visible: true })).toHaveCount(1, { timeout: 60_000 });
  await expect(async () => { // 누르고 있으면 글쇠 소식이 되풀이해 온다
    await page.keyboard.down('KeyQ');
    await page.keyboard.down('KeyM');
    expect((await where(page)).length).toBe(2);
  }).toPass({ timeout: 10_000 });
  const [q, m] = await where(page);
  expect(q[0]).toBeLessThan(0.15);
  expect(m[0]).toBeGreaterThan(q[0]);
  expect(m[1]).toBeGreaterThan(q[1]);
  expect([q[2], m[2]]).toEqual([1, 1]);
  await page.keyboard.up('KeyQ');
  await expect.poll(async () => (await where(page)).length).toBe(1);
  await page.keyboard.up('KeyM');
  await expect.poll(() => hands(page)).toBe('');
});

test('둘러보기의 짧은 벽에서는 자판이 벽을 건드리지 않고, 크게 보면 닿는다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/explore');
  await page.waitForFunction(() => Boolean((window as unknown as Wall).happyWall), null, { timeout: 60_000 });
  await page.keyboard.down('KeyF');
  await page.waitForTimeout(500);
  expect(await hands(page)).toBe('');
  await page.keyboard.up('KeyF');
  await expect(page.getByText('자판을 쳐 보세요')).toHaveCount(0);

  await page.getByRole('button', { name: '크게 보기' }).click();
  await expect(async () => {
    await page.keyboard.down('KeyF');
    expect(await where(page)).toHaveLength(1);
  }).toPass({ timeout: 40_000 });
  // 크게 보는 동안 벽 위에는 닫기 단추만 있다 — 오른쪽 아래 핀도 벽 뒤로 간다
  await expect.poll(() => page.evaluate(() => Boolean(document.elementFromPoint(innerWidth - 50, innerHeight - 50)?.closest('.xw-big')))).toBe(true);
});

test('탭 키가 벽에 갇히지 않고 아래 단추로 간다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/exhibitions/wall/strings');
  await expect(page.getByText('자판을 쳐 보세요').filter({ visible: true })).toHaveCount(1, { timeout: 60_000 });
  const stops: string[] = [];
  for (let i = 0; i < 4; i++) { // 본문으로 건너뛰기 다음은 벽이 아니라 아래 단추들이다
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => {
      const at = document.activeElement!;
      return at.id === 'happy-wall-canvas' ? '벽' : at.closest('.xw-bar') ? '아래' : at.className;
    }));
  }
  expect(stops).not.toContain('벽');
  expect(stops.at(-1)).toBe('아래');
});
