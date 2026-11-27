import { test, expect } from '../fixtures';
import { choose } from '../pages/LeavePage';
import { USERS } from '../support/testData';

// Read only: opens Request Leave as Approval Flow, picks Leave Type and Half Day Period, never submits.
// The dialog is closed by reloading /leave, not Cancel: Cancel opens a "Discard your changes?" confirm, and nothing in it is clicked.
// Each round reloads /leave first, so the picks race the My Requests table loading behind the dialog (the C failure, 27 Nov).
// Run by path only: npx playwright test tests/probes/dropdown-probe.spec.ts --project=chromium

const ROUNDS = 20;

test('Probe: Leave Type and Half Day Period picks register (20 rounds, nothing submitted)', async ({ page, asUser }) => {
  test.setTimeout(10 * 60_000);
  let retries = 0;
  await asUser(USERS.employee, `picks dropdowns ${ROUNDS} times without submitting`, async () => {
    for (let i = 1; i <= ROUNDS; i++) {
      const halfDay = i % 2 ? 'Morning' : 'Afternoon';
      await page.goto('/leave'); // also closes the previous round's dialog without clicking anything
      await expect(page.getByRole('dialog', { name: 'Request Leave' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Request Leave' }).click();
      const dialog = page.getByRole('dialog', { name: 'Request Leave' });
      await expect(dialog).toBeVisible();
      const r1 = await choose(page, dialog.getByRole('combobox', { name: 'Leave Type' }), 'Annual leave');
      await dialog.getByText('Half day', { exact: true }).click();
      const r2 = await choose(page, dialog.getByRole('combobox', { name: 'Half Day Period' }), halfDay);
      retries += r1 + r2;
      console.log(`Round ${i}: Leave Type retries ${r1}, Half Day Period (${halfDay}) retries ${r2}`);
    }
    await page.goto('/leave');
    await expect(page.getByRole('dialog', { name: 'Request Leave' })).toHaveCount(0);
  });
  console.log(`Dropdown probe: ${ROUNDS * 2} picks, ${retries} retries`);
});
