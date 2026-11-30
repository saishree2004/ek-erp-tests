import { test } from '@playwright/test';
import { applyOrgState, BASELINE, printSettings } from './flowState';
import { requireTestRole } from './orgSetup';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Project "leave-baseline": runs before the leave flow. Forces the baseline, then checks Test's role (manual on Platform).
test('Leave flow setup: force baseline and check Test is hr_admin', async ({ page }) => {
  await applyOrgState(page, BASELINE);
  await requireTestRole(page, 'hr_admin', 'the leave flow');
  await printSettings(page, 'Baseline');
});
