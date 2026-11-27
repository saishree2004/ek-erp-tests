import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER, forcedFailure } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel } from '../pages/NotificationsPanel';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager, so Head is the approver and refers the request to HR.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, NO_MANAGER));

test('Scenario D1: Head refers to HR, HR Admin approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario D1'); // read only, stops before any request
  forcedFailure('D1'); // FORCE_FAIL=D1: proves the teardown restore
  const reason = uniqueReason();
  const day = planSlot('D1'); // picked by leave-plan for this run
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

  let submitted = false;
  let approved = false;
  try {
    await asUser(USERS.employee, 'requests a half day of Annual leave', async () => {
      await leave.goto();
      await leave.requireAnnualBalance();
      submitted = true;
      await leave.requestLeave(day, reason, day.period);
      await expect(leave.row(reason)).toContainText('Pending');
    });

    await asUser(USERS.head, 'refers the request to HR', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await leave.referToHr(reason);
      // Reload, then print what Head sees now (print only).
      if (await leave.peek(reason, 'Head (after referral)', 'Team Requests')) {
        console.log(`Head (after referral): row: ${(await leave.row(reason).first().innerText()).replace(/\s+/g, ' ')}`);
      }
    });

    await asUser(USERS.hrAdmin, 'finds the referred request and approves it', async () => {
      await notifications.printFirst(3, USERS.hrAdmin.name);
      let approveTab: 'All Requests' | 'Team Requests' | undefined;
      for (const tab of ['All Requests', 'Team Requests'] as const) {
        const buttons = await leave.peek(reason, USERS.hrAdmin.name, tab);
        if (!approveTab && buttons?.includes('Approve')) approveTab = tab;
      }
      if (!approveTab) throw new Error(`HR Admin has no Approve for ${reason} on All Requests or Team Requests`);
      await leave.goto();
      await leave.tab(approveTab);
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
      console.log(`HR Admin approved on ${approveTab}`);
    });

    // Print only. The Owner never clicks Approve or Reject.
    await asUser(USERS.owner, 'looks for the request on All Requests', async () => {
      await leave.peek(reason, USERS.owner.name, 'All Requests');
      await notifications.printFirst(3, USERS.owner.name);
    });

    await asUser(USERS.employee, 'sees the request approved', async () => {
      await leave.goto();
      await expect(leave.row(reason)).toContainText(/approved/i);
      console.log(`Employee: row: ${(await leave.row(reason).first().innerText()).replace(/\s+/g, ' ')}`);
      console.log(`Annual leave balance after approval: ${await leave.annualBalance()} days`);
      await notifications.printFirst(3, 'Approval Flow');
    });
  } catch (err) {
    // Approved leave cannot be cancelled, so cleanup only runs when the test failed before approval.
    if (submitted && !approved) {
      await asUser(USERS.employee, 'cleanup: cancels its own pending request', () => leave.cancelOwn(reason)).catch(
        (cleanupErr) => console.log(`Cleanup failed, request may be left: ${reason}\n${cleanupErr}`),
      );
    }
    throw err;
  }
});
