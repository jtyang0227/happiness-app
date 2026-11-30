import { defineConfig } from 'vitest/config';

// 단위 테스트 — 서버·DB 없이 돈다.
export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
  },
});
