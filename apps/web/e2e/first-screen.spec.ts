import { expect, test } from '@playwright/test';

/** 첫 화면은 전시 — 홈 화면에 설치한 앱도, 예전에 설치해 /explore로 열리는 아이콘도 */
const wall = '.xw-rest';

test('설치 정보의 시작 주소가 전시(/)다', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.start_url).toBe('/');
});

test.describe('설치한 앱', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    // 아이콘으로 열면 기록이 하나뿐이다 — 시험 브라우저는 빈 탭에서 옮겨 와 둘이라 하나로 보이게 한다
    await page.addInitScript(() => Object.defineProperty(history, 'length', { value: 1 }));
  });

  test('예전 아이콘(/explore)으로 열어도 전시부터, 둘러보기로 갈 수 있고 새로고침해도 거기 있다', async ({ page }) => {
    await page.goto('/explore');
    await expect(page.locator(wall)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');
    // 보이지 않지만 화면 읽기 프로그램이 읽는 제목
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('해피니스, 만지면 반응하는 사진 벽');
    await page.getByRole('button', { name: '해피니스 둘러보기' }).click();
    await expect(page).toHaveURL(/\/explore$/);
    await page.reload();
    await expect(page.getByRole('link', { name: '둘러보기' }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/explore$/);
  });

  test('메뉴가 붙은 주소는 그대로 연다', async ({ page }) => {
    await page.goto('/explore?tab=works');
    await expect(page.getByRole('link', { name: '둘러보기' }).first()).toBeVisible();
    await expect(page).toHaveURL(/tab=works$/);
  });
});

test('브라우저에서 둘러보기 주소를 열면 둘러보기 그대로', async ({ page }) => {
  await page.goto('/explore');
  await expect(page.getByRole('link', { name: '둘러보기' }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/explore$/);
});

test('사진 서버가 잠들어 있어도 기본 그림이 바로 걸리고, 그 그림은 브라우저가 기억해 둔다', async ({ page, request }) => {
  await page.route('**/api/photos?*', () => {}); // 끝까지 답하지 않는다
  await page.route('**/wall/v5/engine.bin', () => {});
  await page.goto('/');
  await expect(page.locator('.xw-now')).toContainText('기본 그림', { timeout: 4000 });
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.xw-still')].some(i => i.complete && i.naturalWidth > 0));
  // 다시 올 때마다 서버에 묻지 않게 — 첫 그림이 그만큼 빨리 뜬다
  const drawn = await request.get('/wall/base/sea.webp');
  expect(drawn.headers()['cache-control']).toBe('public, max-age=604800');
});

for (const [name, width, height] of [['PC', 1280, 720], ['휴대폰', 390, 844]] as const) {
  test(`${name} — 벽이 켜지기 전에도 불빛이 손을 따라오고, 멈추면 사진만 남는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route('**/wall/v5/engine.bin', () => {}); // 엔진을 받는 중에 머문다
    await page.goto('/');
    await expect(page.locator(wall)).toBeVisible();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.xw-still')].some(i => i.complete && i.naturalWidth > 0));
    const torch = page.locator('[data-torch]');
    await expect(torch).toHaveCSS('opacity', '0');
    await page.mouse.move(width * 0.3, height * 0.4);
    await page.mouse.move(width * 0.4, height * 0.4);
    await expect(torch).toHaveCSS('opacity', '1');
    const at = await torch.evaluate(el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.left, r.right]; });
    expect(Math.abs(at[0] - width * 0.4)).toBeLessThan(width * 0.12);
    expect(at[2]).toBeLessThan(0); // 어둠이 양쪽 끝까지 닿는다
    expect(at[3]).toBeGreaterThan(width);
    await expect(torch).toHaveCSS('opacity', '0', { timeout: 6000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
