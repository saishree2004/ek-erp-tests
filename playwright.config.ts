import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

for (const name of ['BASE_URL', 'MGR_USER', 'MGR_PASS']) {
  if (!process.env[name]) throw new Error(`Missing ${name}. Set it in .env.`);
}

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* The flow shares the same users, so tests run one at a time, in order. */
  fullyParallel: false,
  workers: 1,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Never retry: a retry would create and approve a second leave request. */
  retries: 0,
  /* Scenario A runs 7 impersonations in one test. */
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  /* Logs in once outside the test runner, so the password never reaches a trace or report. */
  globalSetup: './tests/auth.setup.ts',
  use: {
    baseURL: process.env.BASE_URL,
    storageState: '.auth/superadmin.json',
    actionTimeout: 30_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
