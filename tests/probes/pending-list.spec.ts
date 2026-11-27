import { test } from '../fixtures';
import { LeavePage } from '../pages/LeavePage';
import { USERS } from '../support/testData';

// Read only: prints Approval Flow's Pending requests on My Requests and the Annual leave balance. Clicks nothing but page links.
// Run by path only: npx playwright test tests/probes/pending-list.spec.ts --project=chromium
test('Probe: list Approval Flow Pending requests and balance', async ({ page, asUser }) => {
  const leave = new LeavePage(page);
  await asUser(USERS.employee, 'reads My Requests', async () => {
    await leave.goto();
    console.log(`Annual leave balance: ${await leave.annualBalance()} days`);
    const pending = await leave.pendingRows();
    pending.forEach((t) => console.log(`Pending: ${t}`));
    console.log(`Pending rows: ${pending.length}`);
  });
});
