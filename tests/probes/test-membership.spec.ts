import { expect, test } from '@playwright/test';
import { USERS } from '../support/testData';
import { ALLOWED_TENANT, ALLOWED_TENANT_SLUG } from '../setup/orgSetup';

// Read only: prints every column of Test's row on Platform > Tenants > EK Demo Services > Users & Roles,
// to find the role and "Counts as staff". Only links and the tab are clicked.
// Run by path only: npx playwright test tests/probes/test-membership.spec.ts --project=chromium
test('Probe: Test membership in EK Demo Services (read only)', async ({ page }) => {
  await page.goto('/platform/tenants');
  const tenantRow = page.getByRole('row').filter({ hasText: ALLOWED_TENANT_SLUG });
  await expect(tenantRow).toHaveCount(1);
  await tenantRow.getByRole('link', { name: ALLOWED_TENANT, exact: true }).click();
  await page.getByRole('tab', { name: 'Users & Roles' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Users & Roles' });
  await expect(panel.getByRole('columnheader').first()).toBeVisible();
  const headers = (await panel.getByRole('columnheader').allInnerTexts()).map((t) => t.trim());
  console.log(`Users & Roles headers: ${JSON.stringify(headers)}`);
  const rows = panel.getByRole('row').filter({ hasText: USERS.hrAdmin.email });
  console.log(`Rows matching ${USERS.hrAdmin.email}: ${await rows.count()}`);
  for (let i = 0; i < (await rows.count()); i++) {
    const cells = (await rows.nth(i).getByRole('cell').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' '));
    console.log(`Row ${i + 1}: ${JSON.stringify(cells)}`);
    console.log(`Row ${i + 1} switches: ${JSON.stringify(await rows.nth(i).getByRole('switch').evaluateAll((els) => els.map((e) => e.getAttribute('aria-checked'))))}`);
  }
  const all = await panel.getByRole('row').filter({ has: page.getByRole('cell') }).evaluateAll((trs) =>
    trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim()).filter((_, i) => i === 2 || i === 3).join(' / ')),
  );
  console.log(`All members, Roles / Type: ${JSON.stringify(all)}`);
  console.log(`Rows matching testuser@ekrasunya.cloud: ${await panel.getByRole('row').filter({ hasText: 'testuser@ekrasunya.cloud' }).count()}`);
});
