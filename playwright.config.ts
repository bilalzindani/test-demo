import { defineConfig, devices } from '@playwright/test';

const port = process.env.E2E_PORT ?? '4100';
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;

/**
 * End-to-end journeys against the production build (`pnpm build`), served by e2e/serve.mjs
 * on a freshly created database. Set E2E_BASE_URL to point the suite at a running deployment instead.
 */
export default defineConfig({
  testDir: './e2e',
  // The journeys share one restaurant and walk tables through their whole lifecycle.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'node e2e/serve.mjs',
        url: `${baseURL}/api/ready`,
        timeout: 60_000,
        reuseExistingServer: false,
        stdout: 'pipe',
        stderr: 'pipe',
      },
});
