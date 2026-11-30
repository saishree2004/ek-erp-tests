import { expect, test } from '@playwright/test';
import { USERS } from '../support/testData';

// Read only: on Platform > Users, prints Test's row controls, opens "Add to Tenant" and prints every field,
// the select values and the "Counts as staff" switch, then closes with the dialog's x. Never clicks OK, never the chip x.
// Run by path only: npx playwright test tests/probes/add-to-tenant-dialog.spec.ts --project=chromium
test('Probe: Add to Tenant dialog for Test (read only, closes without OK)', async ({ page }) => {
  const email = USERS.hrAdmin.email;
  await page.goto('/platform/users');
  await page.getByRole('textbox', { name: /search/i }).fill(email);
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toHaveCount(1);
  console.log(`Row text: ${JSON.stringify((await row.innerText()).replace(/\s+/g, ' '))}`);
  const buttons = await row.locator('button, [role="button"], .ant-tag-close-icon, [aria-label]').evaluateAll((els) =>
    els.map((e) => `${e.tagName.toLowerCase()} role=${e.getAttribute('role')} aria-label=${e.getAttribute('aria-label')} class=${e.className && String(e.className).slice(0, 60)} text=${(e.textContent ?? '').trim().slice(0, 30)}`),
  );
  console.log(`Row controls:\n  ${buttons.join('\n  ')}`);

  await row.getByRole('button').last().click();
  const items = await page.getByRole('menuitem').allInnerTexts();
  console.log(`Menu items: ${JSON.stringify(items.map((t) => t.trim()))}`);
  await page.getByRole('menuitem', { name: 'Add to Tenant' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCount(1);
  console.log(`Dialog title: ${JSON.stringify((await dialog.locator('.ant-modal-title').innerText()).trim())}`);
  console.log(`Labels: ${JSON.stringify((await dialog.locator('label').allInnerTexts()).map((t) => t.trim()))}`);
  const selects = await dialog.locator('.ant-select').evaluateAll((els) =>
    els.map((e) => `id=${e.querySelector('input')?.id} shows=${JSON.stringify((e.querySelector('.ant-select-selection-item, .ant-select-selection-placeholder')?.textContent ?? '').trim())}`),
  );
  console.log(`Selects: ${JSON.stringify(selects)}`);
  console.log(`Switches: ${JSON.stringify(await dialog.getByRole('switch').evaluateAll((els) => els.map((e) => `id=${e.id} aria-checked=${e.getAttribute('aria-checked')}`)))}`);
  console.log(`Dialog text: ${JSON.stringify((await dialog.innerText()).replace(/\s+/g, ' '))}`);
  console.log(`Dialog buttons: ${JSON.stringify((await dialog.getByRole('button').allInnerTexts()).map((t) => t.trim()))}`);

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  console.log(`After close: ${JSON.stringify((await row.innerText()).replace(/\s+/g, ' '))}`);
});
