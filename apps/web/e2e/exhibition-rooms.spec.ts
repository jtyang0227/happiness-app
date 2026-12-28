import { expect, test, type Page } from '@playwright/test';

/** ?still=1 — 방이 스스로 돌지 않고, 시험이 부른 만큼만 시간이 흐른다 */
interface Room {
  step(dt: number, show?: boolean): void;
  look(x: number, z: number, yaw: number, pitch: number): void;
  where(): { x: number; z: number; goal: unknown; held: boolean; still: number };
}
type Name = 'rainRoom' | 'fireflyRoom' | 'fujiRoom';

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.text().includes('THREE.')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

const run = (page: Page, name: Name, seconds: number) => page.evaluate(([n, s]) => {
  const room = (window as unknown as Record<string, Room>)[n];
  for (let i = 1; i <= s * 20; i += 1) room.step(1 / 20, i === s * 20);
}, [name, seconds] as const);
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
