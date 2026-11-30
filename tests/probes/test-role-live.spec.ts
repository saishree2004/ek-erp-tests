import { test } from '@playwright/test';
import { USERS } from '../support/testData';
import { readMembership, setTestRole } from '../setup/orgSetup';

// LIVE, no leave: Test hr_admin -> employee -> hr_admin on Platform, reading Users & Roles back after each step.
// With FORCE_FAIL=after-remove it stops right after the first remove (kill test); then run npm run test:leave:restore.
// Run by path only: npx playwright test tests/probes/test-role-live.spec.ts --project=chromium
test('Probe: Test role round trip on Platform (live, no leave)', async ({ page }) => {
  const show = async (label: string) => console.log(`${label}: ${JSON.stringify(await readMembership(page, USERS.hrAdmin))}`);
  await show('Before');
  await setTestRole(page, USERS.hrAdmin, 'employee');
  await show('After employee');
  await setTestRole(page, USERS.hrAdmin, 'hr_admin');
  await show('After hr_admin');
});
