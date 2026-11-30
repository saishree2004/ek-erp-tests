import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/* Probes only, one file at a time: npm run probe:<name>. Kept out of playwright.config.ts so the VS Code test list
   and "Run all" never pick them up. Probes that write to the ERP also need ALLOW_LIVE_PROBE=1. */
export default defineConfig({
  ...base,
  testDir: './tests/probes',
  projects: [{ name: 'probes', use: { ...devices['Desktop Chrome'] } }],
});
