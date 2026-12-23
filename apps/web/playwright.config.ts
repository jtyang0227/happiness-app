import { defineConfig } from '@playwright/test';

/**
 * 화면 전체 흐름 시험 — 운영과 같은 빌드(`next start`)에 가짜 API(e2e/stub-api.mjs)를 붙인다.
 * 실행: npm run build:e2e && npm run e2e
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:3100', viewport: { width: 1280, height: 720 }, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node e2e/stub-api.mjs', url: 'http://localhost:4010/api/portfolio/jt' },
    { command: 'npx next start -p 3100', url: 'http://localhost:3100/api/bff/health', env: { LOCAL_CSP: '1' } },
  ],
});
