import { expect, test, type Page } from '@playwright/test';

/** ?still=1 — 방이 스스로 돌지 않고, 시험이 부른 만큼만 시간이 흐른다 */
interface Room {
  step(dt: number, show?: boolean): void;
  look(x: number, z: number, yaw: number, pitch: number): void;
  where(): { x: number; z: number; goal: unknown; held: boolean; still: number };
}
type Name = 'rainRoom' | 'fireflyRoom' | 'fujiRoom' | 'monetRoom' | 'incursionRoom';

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  // 셰이더를 나눠 준비하는 기능이 시험 환경에 없다는 알림은 잘못이 아니다
  page.on('console', (m) => { if (m.text().includes('THREE.') && !m.text().includes('KHR_parallel_shader_compile')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

const run = (page: Page, name: Name, seconds: number, perSecond = 20) => page.evaluate(([n, s, p]) => {
  const room = (window as unknown as Record<string, Room>)[n];
  for (let i = 1; i <= s * p; i += 1) room.step(1 / p, i === s * p);
}, [name, seconds, perSecond] as const);
const where = (page: Page, name: Name) => page.evaluate((n) => (window as unknown as Record<string, Room>)[n].where(), name);
const enter = async (page: Page, path: string, name: Name) => {
  await page.goto(`/exhibitions/${path}?still=1`);
  await page.getByRole('button', { name: '들어가기' }).click();
  await run(page, name, 1);
};

test('비: 꾹 누르면 붙잡고, 놓아도 걸어가지 않는다. 짧게 누르면 걸어간다', async ({ page }) => {
  await enter(page, 'rain', 'rainRoom');
  await page.mouse.move(400, 560);
  await page.mouse.down();
  await expect.poll(async () => (await where(page, 'rainRoom')).held).toBe(true);
  await page.mouse.move(520, 560, { steps: 4 });
  expect((await where(page, 'rainRoom')).held).toBe(true);
  await page.mouse.up();
  expect(await where(page, 'rainRoom')).toMatchObject({ held: false, goal: null });

  await page.mouse.click(400, 560);
  expect((await where(page, 'rainRoom')).goal).not.toBeNull();
});

test('비: 바로 끌면 둘러보기만 하고, 스페이스로도 붙잡는다', async ({ page }) => {
  await enter(page, 'rain', 'rainRoom');
  await page.mouse.move(400, 400);
  await page.mouse.down();
  await page.mouse.move(460, 400, { steps: 3 });
  await page.waitForTimeout(500);
  expect(await where(page, 'rainRoom')).toMatchObject({ held: false, goal: null });
  await page.mouse.up();

  await page.keyboard.down('Space');
  expect((await where(page, 'rainRoom')).held).toBe(true);
  await page.keyboard.up('Space');
  expect((await where(page, 'rainRoom')).held).toBe(false);
});

test('반딧불: 가만히 있으면 60초 동안 자동 관람이 데려가지 않는다', async ({ page }) => {
  await enter(page, 'firefly-grove', 'fireflyRoom');
  await run(page, 'fireflyRoom', 55);
  expect((await where(page, 'fireflyRoom')).still).toBeGreaterThan(50);
  await run(page, 'fireflyRoom', 10);
  expect((await where(page, 'fireflyRoom')).still).toBeLessThan(1);
});

test('후지산: 꾹 눌러도 지금처럼 걸어간다', async ({ page }) => {
  await enter(page, 'fuji-views', 'fujiRoom');
  await page.mouse.move(640, 600);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.up();
  expect(await where(page, 'fujiRoom')).toMatchObject({ held: false });
  expect((await where(page, 'fujiRoom')).goal).not.toBeNull();
});

test('인커전: 안내 글을 읽는 동안 지구는 멀리 머물고, 들어서면 떨어진다', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/exhibitions/incursion?still=1');
  await page.waitForFunction(() => 'incursionRoom' in window);
  await run(page, 'incursionRoom', 90, 10);
  await page.getByRole('button', { name: '들어가기' }).click();
  await run(page, 'incursionRoom', 1);
  const line = page.locator('.sw-hint[aria-live="polite"]');
  await expect(line).toContainText('멀리');
  await run(page, 'incursionRoom', 24);
  await expect(line).toContainText('낙하');
});

/** 그림 앞을 차례로 옮겨 서며 설명 글을 본다. 한 걸음마다 물결을 계산해 무거우니 걸음을 성기게, 화면은 작게 한다 */
const strollMonet = async (page: Page, stops: readonly (readonly [number, string])[]) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await enter(page, 'monet-day', 'monetRoom');
  const caption = page.locator('.sw-hint[aria-live]');
  for (const [i, words] of stops) {
    await page.evaluate((k) => {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      (window as unknown as Record<string, Room>).monetRoom.look(Math.cos(a) * 3, Math.sin(a) * 3, 0, 0);
    }, i);
    await run(page, 'monetRoom', 3, 4);
    await expect(caption).toContainText(words);
  }
};

// 갈 때와 돌아올 때를 나눈다 — 한 시험에 모으면 느린 기계에서 제한 시간(30초)을 넘긴다
test('모네: 그림을 따라 걸으면 시각이 바뀐다', ({ page }) =>
  strollMonet(page, [[0, '새벽'], [1, '아침'], [2, '한낮']]));

test('모네: 되돌아 걸으면 시각도 되돌아오고, 빈 자리에는 밤이 온다', ({ page }) =>
  strollMonet(page, [[2, '한낮'], [1, '아침'], [0, '새벽'], [-0.5, '밤']]));
