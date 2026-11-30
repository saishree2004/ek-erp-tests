import { test } from '@playwright/test';
import { USERS } from '../support/testData';
import { readTenantRole } from '../setup/orgSetup';

// Read only: prints Test's role in EK Demo Services from the Platform > Users tenant chip. Search and hover only.
// Run by path only: npm run probe:test-role
test('Probe: Test role in EK Demo Services', async ({ page }) => {
  console.log(`Test's role in EK Demo Services: ${await readTenantRole(page, USERS.hrAdmin)}`);
});
