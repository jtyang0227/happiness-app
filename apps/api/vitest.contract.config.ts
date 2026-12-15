import { defineConfig } from 'vitest/config';

// 계약 테스트 — HTTP로만 말하므로 API_BASE_URL을 바꿔 Rust 서버(기본 8090)에 돌린다.
export default defineConfig({
  test: {
    include: ['test/contract/**/*.test.ts'],
    testTimeout: 20000,
    fileParallelism: false,
  },
});
