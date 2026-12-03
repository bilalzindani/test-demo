import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

/**
 * End-to-end tests run against the production build (vite preview).
 *  - desktop: shop, product pages, Studio, QR hand-off
 *  - android: live AR through a simulated WebXR phone (tests/e2e/fixtures/webxr-mock.js)
 *  - iphone:  Apple AR Quick Look (USDZ export), emulated in Chromium
 * WebGL runs on SwiftShader, so it works on machines without a GPU (CI).
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    locale: 'en-GB',
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } }, testMatch: /(shop|studio|pages)\.spec\.ts/ },
    { name: 'android', use: { ...devices['Pixel 7'] }, testMatch: /android-.*\.spec\.ts/ },
    { name: 'iphone', use: { ...devices['iPhone 13'], browserName: 'chromium' }, testMatch: /iphone-.*\.spec\.ts/ },
  ],
});
