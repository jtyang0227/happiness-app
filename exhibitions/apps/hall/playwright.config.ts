import { defineConfig, devices } from '@playwright/test';

/** 빌드한 정적 파일(out)을 그대로 띄워 크로미움과 WebKit(사파리의 엔진)에서 연다 */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4180', locale: 'ko-KR' },
  webServer: {
    command: 'python3 -m http.server 4180 --bind 127.0.0.1 --directory out',
    url: 'http://127.0.0.1:4180/',
    reuseExistingServer: false,
    stderr: 'ignore',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'webkit-phone', use: { ...devices['iPhone 15'] } },
  ],
});
