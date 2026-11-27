import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { ApprovalsPage } from '../pages/ApprovalsPage';
import { LeavePage } from '../pages/LeavePage';
import { USERS, leaveDate, uniqueReason } from '../support/testData';

// Run only when asked. Limit: test.fail also "passes" on a wrong locator; this test
// only tells you something once BUG-001 is fixed and it turns into an unexpected pass.
test('BUG-001: pending request shows in the Supervisor Approvals inbox', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'BUG-001'); // read only, stops before any request
  const reason = uniqueReason();
  const day = leaveDate(1); // one valid day after Scenario A's date, so they never share a date
  const leave = new LeavePage(page);
  console.log(`Leave date: ${day.display}, reason: ${reason}`);

  let submitted = false;
  const cleanup = () => asUser(USERS.employee, 'cleanup: cancels its own pending request', () => leave.cancelOwn(reason));

  try {
    await asUser(USERS.employee, 'requests a half day of Annual leave', async () => {
      await leave.goto();
      await leave.requireAnnualBalance(1.0);
      submitted = true;
      await leave.requestLeave(day, reason);
      await expect(leave.row(reason)).toContainText('Pending');
    });

    await asUser(USERS.supervisor, 'sees the request in the Approvals inbox', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await leave.expectOneRow(reason);
      // Only now: a setup failure above stays a real failure and cannot pass as the known bug.
      test.fail(true, 'BUG-001');
      const approvals = new ApprovalsPage(page);
      await approvals.openInbox();
      await expect(approvals.inboxItem(reason)).toBeVisible();
    });
  } catch (err) {
    if (submitted) await cleanup().catch((e) => console.log(`Cleanup failed, request may be left: ${reason}\n${e}`));
    throw err;
  }
  await cleanup();
});
