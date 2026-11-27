import { test } from '@playwright/test';
import { applyOrgState, BASELINE, printSettings } from './flowState';

// Project "leave-restore": teardown of "leave-baseline", so it runs after the flow even when tests fail.
// Alone: npm run test:leave:restore
test('Leave flow teardown: restore baseline', async ({ page }) => {
  await applyOrgState(page, BASELINE);
  await printSettings(page, 'Restored');
});
