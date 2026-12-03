import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    // One shared test database: run files one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/tableflow_test',
      APP_ORIGIN: 'http://localhost:5173',
      GUEST_TOKEN_SECRET: 'test-guest-token-secret-which-is-long-enough',
      LOG_LEVEL: 'silent',
    },
  },
});
