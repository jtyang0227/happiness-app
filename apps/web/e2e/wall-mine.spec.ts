import { expect, test, type Page } from '@playwright/test';

/** 첫 화면 "내 사진 걸어 보기" — 고른 사진은 이 화면에만 걸리고 서버로 가지 않는다. */
test.use({ viewport: { width: 480, height: 320 } }); // 그래픽카드 없는 시험 기계에서도 벽이 제 속도로 넘어가게 작게 연다

const PHOTO = 'public/exhibitions/edo/0.jpg';
const choose = (page: Page) => page.locator('input[type="file"][accept="image/*"][multiple]').first().setInputFiles(PHOTO);

test('고른 사진이 바로 걸리고, 서버로 보내지 않으며, 내리면 원래 사진으로 돌아간다', async ({ page }) => {
  test.setTimeout(120_000);
  const sent: number[] = [];
  page.on('request', r => { if (r.method() !== 'GET') sent.push(r.postDataBuffer()?.length ?? 0); });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '내 사진 걸어 보기' })).toBeVisible();
  await choose(page);
  await expect(page.getByText('내 사진을 걸었어요')).toBeVisible();
  await expect(page.locator('.xw-now')).toContainText('내 사진', { timeout: 45_000 }); // 벽이 켜져 있으면 한 번 넘어간 뒤에 바뀐다

  await page.getByRole('button', { name: '내 사진', exact: true }).click();
  await expect(page.getByText('서버에 올리지 않아요. 해피니스를 닫으면 사라져요.')).toBeVisible();
  await page.getByRole('button', { name: '내 사진 내리기' }).click();
  await expect(page.getByRole('button', { name: '내 사진 걸어 보기' })).toBeVisible();
  await expect(page.locator('.xw-now')).toContainText('기본 그림', { timeout: 45_000 });
  expect(Math.max(0, ...sent)).toBeLessThan(10_000); // 사진이 실린 요청이 없다
});

test('사진을 다듬는 사이에 다른 화면으로 가면 아무 일도 일어나지 않는다', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function decode() {
      if (this.src.startsWith('blob:')) await new Promise(r => { setTimeout(r, 1500); });
      return real.call(this);
    };
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '내 사진 걸어 보기' })).toBeVisible();
  await choose(page);
  await page.locator('.xw-go').click();
  await expect(page).toHaveURL(/\/explore/);
  await page.waitForTimeout(2500);
  await expect(page.getByText('내 사진을 걸었어요')).toHaveCount(0);
});
