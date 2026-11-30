import { test } from '@playwright/test';
import { applyOrgState, BASELINE, printSettings } from './flowState';
import { setTestRole } from './orgSetup';
import { USERS } from '../support/testData';

// Project "leave-restore": teardown of "leave-baseline", so it runs after the flow even when tests fail.
// Alone: npm run test:leave:restore
test('Leave flow teardown: restore baseline', async ({ page }) => {
  // Re-adds Test as hr_admin when missing (run killed between remove and add) or swaps it back when it is employee.
  await setTestRole(page, USERS.hrAdmin, 'hr_admin');
  await applyOrgState(page, BASELINE);
  await printSettings(page, 'Restored');
});
