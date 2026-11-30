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
    // PROBE_ROWS=AT-261130: also prints every row containing it, read exactly as z-final reads them.
    const want = process.env.PROBE_ROWS;
    if (want) {
      await leave.goto(); // allRows starts from the current page
      const all = await leave.allRows();
      console.log(`Rows read: ${all.length}`);
      all.filter((t) => t.includes(want)).forEach((t) => console.log(`Row: ${t}`));
    }
  });
});
