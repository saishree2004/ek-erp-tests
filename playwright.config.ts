import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import { uniqueReason } from './tests/support/testData';

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

for (const name of ['BASE_URL', 'MGR_USER', 'MGR_PASS']) {
  if (!process.env[name]) throw new Error(`Missing ${name}. Set it in .env.`);
}

/* One stamp per run (workers inherit it): the final leave-flow check treats AT-<stamp> >= this as "this run". */
process.env.LEAVE_RUN_START ??= uniqueReason().slice(3);

const LEAVE_FLOW = [/leave\/bug-001-[^/]+\.spec\.ts$/, /leave\/scenario-[^/]+\.spec\.ts$/, /leave\/z-final-no-pending\.spec\.ts$/];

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
    /* npm run test:leave: leave-plan (read only) picks free dates and checks the balance, leave-baseline forces the
       baseline, leave-flow runs BUG-001, A, B, C, D1, D2, E and the final no-Pending check in file-name order,
       leave-restore (teardown) restores the baseline even when tests fail. npm run test:leave:plan runs leave-plan only. */
    {
      name: 'leave-plan',
      testMatch: /setup\/leave-plan\.setup\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'leave-baseline',
      testMatch: /setup\/leave-baseline\.setup\.ts$/,
      dependencies: ['leave-plan'],
      teardown: 'leave-restore',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'leave-restore',
      testMatch: /setup\/leave-restore\.teardown\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'leave-flow',
      testMatch: LEAVE_FLOW,
      dependencies: ['leave-baseline'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      /* Unit checks. The flow specs belong to leave-flow only; probes live in playwright.probes.config.ts. */
      name: 'chromium',
      testIgnore: [...LEAVE_FLOW, /probes\//],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
