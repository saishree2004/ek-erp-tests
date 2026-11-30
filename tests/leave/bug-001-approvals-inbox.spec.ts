import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { ApprovalsPage } from '../pages/ApprovalsPage';
import { LeavePage } from '../pages/LeavePage';
import { applyOrgStateIn, BASELINE } from '../setup/flowState';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Known bug BUG-001 (FLOW.md > Known issues; bug report doc "EK ERP leave approval - bug reports"):
// Supervisor's Approvals Inbox is empty although the request is pending. Runs first in leave-flow, at baseline.
// test.fail is set only after the request is visibly pending, so a setup failure stays a real failure.
// Limit: test.fail also "passes" on a wrong inbox locator; the signal is an unexpected pass once BUG-001 is fixed.
// Balance: none, the request is cancelled at the end.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, BASELINE));

test('BUG-001: pending request shows in the Supervisor Approvals inbox', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'BUG-001'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('BUG-001'); // picked by leave-plan for this run
  const leave = new LeavePage(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

  let submitted = false;
  const cleanup = () => asUser(USERS.employee, 'cleanup: cancels its own pending request', () => leave.cancelOwn(reason));

  try {
    await asUser(USERS.employee, 'requests a half day of Annual leave', async () => {
      await leave.goto();
      await leave.requireAnnualBalance(1.0);
      submitted = true;
      await leave.requestLeave(day, reason, day.period);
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
