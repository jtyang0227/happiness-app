import { expect, test, type Page } from '@playwright/test';

const shown = (page: Page) => page.locator('.ex-layer:not([aria-hidden="true"]) img.ex-photo');

/** 화면 오류와 CSP 위반이 하나라도 있으면 실패 */
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

test('작업을 고르고 시작 → 넘기기 → 멈춤 → 끝내기', async ({ page }) => {
  await page.goto('/exhibit/jt');
  await expect(page.getByRole('heading', { name: '정태' })).toBeVisible();
  await page.getByLabel('걸 사진').selectOption('5');
  await expect(page.getByText('여름, 사진 2장')).toBeVisible();
  await page.getByRole('button', { name: '전시 시작' }).click();

  await expect(shown(page)).toHaveAttribute('alt', '사진 3');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveAttribute('alt', '사진 4');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '이어서' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '전시 시작' })).toBeVisible();
});

test('주소만 열어도 바로 시작하고, 저절로 넘어가며, 깨진 사진은 건너뛴다', async ({ page }) => {
  await page.goto('/exhibit/jt?sec=3&caption=1&start=1');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1');
  await expect(page.locator('.ex-caption span')).toHaveText('사진 1');
  await expect(page.locator('.ex-caption small')).toHaveText('정태');
  await expect(shown(page)).toHaveAttribute('alt', '사진 3', { timeout: 6000 });
});

test('비공개·남의 작업은 걸리지 않는다', async ({ page }) => {
  await page.goto('/exhibit/hidden?start=1');
  await expect(page.getByRole('status')).toHaveText('비공개 포트폴리오예요');
  await page.goto('/exhibit/jt?work=6&start=1');
  await expect(page.getByRole('status')).toHaveText('전시할 작가나 작업을 찾을 수 없어요');
});

test('API가 잠들어 있으면 기다렸다가 스스로 시작한다', async ({ page }) => {
  test.setTimeout(45000);
  await page.goto('/exhibit/asleep?start=1');
  await expect(page.getByRole('status')).toContainText('연결하고 있어요');
  await expect(shown(page)).toHaveAttribute('alt', '사진 1', { timeout: 30000 });
});

test('BFF는 연락처를 내려 주지 않는다', async ({ request }) => {
  const body = await (await request.get('/api/bff/exhibit/jt')).text();
  expect(body).toContain('정태');
  expect(body).not.toMatch(/secret@|010-/);
});

test('기존 화면 — 깊은 주소·새로고침·정책 화면에 다녀오기', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
  await page.goto('/privacy');
  await page.getByRole('link', { name: '이용약관' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Happiness 이용약관');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Happiness 개인정보처리방침');
  await page.goBack();
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
});

test('첫 화면 사진 벽과 노들섬 전시장 — 서버 모드에서도 뜨고, 벽 엔진(WebAssembly)을 CSP가 막지 않는다', async ({ page, request }) => {
  for (const file of ['/wall/v5/wall.js', '/wall/v6/wall.pck', '/wall/v1/wall.js', '/hall/v3/hall.pck']) {
    const got = await request.get(file);
    expect(got.status()).toBe(200);
    expect(got.headers()['cache-control']).toContain('immutable');
  }

  const home = await page.goto('/');
  expect(home?.headers()['content-security-policy']).toContain("'wasm-unsafe-eval'");
  await expect(page.getByRole('region', { name: '전시장' })).toBeVisible();
  await expect(page.getByRole('button', { name: '해피니스 둘러보기' })).toBeVisible();
  // 가장 작은 WebAssembly 모듈 — CSP가 막으면 여기서 던진다
  expect(await page.evaluate(() => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(() => 'ok'))).toBe('ok');

  // 노들섬 전시장은 전시 목록에 카드 없이 아이콘으로만 있다
  await page.goto('/explore?tab=exhibitions');
  await expect(page.getByRole('heading', { name: '내 전시장' })).toHaveCount(0);
  await page.getByRole('link', { name: '노들섬 전시장' }).click();
  await expect(page).toHaveURL(/\/exhibitions\/hall$/);
  await expect(page.getByRole('heading', { level: 1, name: '내 전시장' })).toBeVisible();

  // 전시 모드(app/)는 벽을 쓰지 않아 WebAssembly 허용이 없다
  const tv = await page.goto('/exhibit/jt');
  expect(tv?.headers()['content-security-policy']).not.toContain('wasm-unsafe-eval');
});

// 방마다 시험을 따로 둔다 — 한 시험에 모으면 방이 늘 때 제한 시간(30초)을 넘긴다
const ROOMS = [
  { path: 'spring-water', title: '솟는 물', files: [] },
  { path: 'monet-day', title: '모네의 하루', files: ['monet/day-a.jpg'] },
  { path: 'rain', title: '비', files: [] },
  { path: 'fuji-views', title: '후지산 서른여섯 경치', files: ['fuji/0.jpg'] },
  { path: 'paris-afternoon', title: '파리의 오후', files: ['paris/0.jpg'] },
  { path: 'incursion', title: '인커전', files: [] },
  { path: 'firefly-grove', title: '반딧불 대숲', files: [] },
  { path: 'edo-seasons', title: '에도의 사계', files: ['edo/0.jpg', 'edo/11.jpg'] },
];
for (const room of ROOMS) {
  test(`걸어 보는 방 "${room.title}" — 서버 모드에서도 뜬다`, async ({ page, request }) => {
    await page.goto(`/exhibitions/${room.path}`);
    await expect(page.getByRole('heading', { level: 1, name: room.title, exact: true })).toBeVisible();
    for (const file of room.files) expect((await request.get(`/exhibitions/${file}`)).status()).toBe(200);
  });
}

test('옛 주소 "내려오는 지구"는 인커전으로 온다', async ({ page }) => {
  await page.goto('/exhibitions/falling-earth');
  await expect(page).toHaveURL(/\/exhibitions\/incursion$/);
  await expect(page.getByRole('heading', { level: 1, name: '인커전', exact: true })).toBeVisible();
});
