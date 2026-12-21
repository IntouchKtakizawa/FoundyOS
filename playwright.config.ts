import { defineConfig, devices } from '@playwright/test';

/**
 * Headless-only browser test configuration.
 * Never switch `headless` to false: all checks run in the background and must not
 * open visible browser windows or steal desktop focus.
 *
 * The dev server port can be overridden with PW_PORT when another Vite server is
 * already using 5173 on the machine.
 */
const PORT = Number(process.env.PW_PORT ?? '5173');
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'artifacts/playwright-report', open: 'never' }],
  ],
  outputDir: 'artifacts/test-results',
  use: {
    baseURL: BASE_URL,
    headless: true,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 10_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      testIgnore: '**/v11-responsive.spec.ts',
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
      testIgnore: '**/v11-responsive.spec.ts',
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
      testIgnore: '**/v11-responsive.spec.ts',
    },
    {
      // Tablet and phone layouts share one spec whose describes set their own viewport.
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 834, height: 1112 } },
      testMatch: '**/v11-responsive.spec.ts',
    },
    {
      name: 'mobile',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true },
      testMatch: '**/v11-responsive.spec.ts',
    },
  ],
  webServer: {
    // Always start a fresh dev server from THIS checkout. Reusing whatever happens to
    // listen on the port once made the suite test an unrelated, stale FoundyOS build.
    // Set PW_PORT to run on another port when 5173 is intentionally in use.
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 30_000,
    env: { BROWSER: 'none' },
  },
});
