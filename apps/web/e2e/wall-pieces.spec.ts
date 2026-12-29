import { expect, test } from '@playwright/test';

/** 만지는 사진 벽 — 작품별 화면 (DESIGN_PROMPT_wall-works.md). 움직임 줄이기에서는 엔진을 켜지 않고 사진만 보인다 */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

for (const [name, width, height] of [['PC', 1280, 720], ['휴대폰', 390, 844]] as const) {
  test(`${name} — 전시 칸에서 작품을 골라 들어가고, 아래 줄에서 옮기고, 나가면 전시 칸이다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/explore?tab=exhibitions');
    const walls = page.getByRole('region', { name: '만지는 사진 벽' });
    await expect(walls.locator('.ex-wall')).toHaveCount(13);
    // 카드마다 그림이 실제로 보인다(한 줄을 통째로 차지한 큰 카드의 그림 높이가 0이 된 적이 있다)
    const low = await walls.locator('.ex-wall img').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 90).length);
    expect(low).toBe(0);
    await expect(walls.getByRole('link', { name: '차례로 보기' })).toHaveAttribute('href', '/');
    await walls.getByRole('link', { name: '유리창' }).click();

    await expect(page).toHaveURL(/\/exhibitions\/wall\/pane$/);
    await expect(page).toHaveTitle('유리창 | Happiness 전시');
    await expect(page.locator('.xw-rest')).toBeVisible();
    const works = page.getByRole('navigation', { name: '벽 작품' });
    await expect(works.getByRole('link')).toHaveText(['낱장', '만화경', '조각', '나비', '유리창', '비늘', '먹', '유화', '현', '비단', '암실', '수면', '모래']);
    await expect(works.locator('[aria-current="page"]')).toHaveText('유리창');
    // 사진만 보일 때는 낼 소리가 없으니 소리 단추도 없다
    await expect(page.getByRole('button', { name: /소리/ })).toHaveCount(0);

    await works.getByRole('link', { name: '비단' }).click();
    await expect(page).toHaveURL(/\/exhibitions\/wall\/silk$/);
    await expect(page).toHaveTitle('비단 | Happiness 전시');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('비단, 만지는 사진 벽');
    await expect(works.locator('[aria-current="page"]')).toHaveText('비단');
    // 휴대폰에서는 이름 줄이 옆으로 밀린다 — 지금 작품은 늘 보인다
    await expect(works.locator('[aria-current="page"]')).toBeInViewport({ ratio: 1 });
    // 화면 가득이라 어느 쪽으로도 넘치지 않는다
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);

    // 작품을 옮긴 기록은 남기지 않아 뒤로 가기 한 번이면 전시 칸이다
    await page.goBack();
    await expect(page).toHaveURL(/tab=exhibitions/);
    await page.goForward();
    await page.getByRole('button', { name: '나가기' }).click();
    await expect(page).toHaveURL(/\/explore\?tab=exhibitions$/);
    await expect(walls).toBeVisible();
  });
}

test('없는 작품 주소는 첫 작품으로 보낸다', async ({ page }) => {
  await page.goto('/exhibitions/wall/nothing');
  await expect(page).toHaveURL(/\/exhibitions\/wall\/prints$/);
});
