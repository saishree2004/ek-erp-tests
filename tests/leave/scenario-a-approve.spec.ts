import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, BASELINE } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel } from '../pages/NotificationsPanel';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';

test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, BASELINE));

test('Scenario A: Supervisor approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario A'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('A'); // picked by leave-plan for this run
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

    await asUser(USERS.supervisor, 'finds the request on Team Requests', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await expect(await leave.expectOneRow(reason)).toContainText('Pending');
      await notifications.printFirst(3, 'Supervisor');
    });

    await asUser(USERS.owner, 'sees the request on All Requests', async () => {
      await leave.goto();
      await leave.tab('All Requests');
      await leave.search(reason);
      const row = await leave.expectOneRow(reason);
      await expect(row).toContainText('Pending');
      // Visibility only. The Owner never clicks Approve or Reject.
      await expect(row.getByRole('button', { name: 'Approve' })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Reject' })).toBeVisible();
    });

    // By design: Head sees Engineering's requests on Team Requests. Report the buttons, click nothing.
    await asUser(USERS.head, 'sees the request on Team Requests', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      const row = await leave.expectOneRow(reason);
      await expect(row).toContainText('Pending');
      for (const name of ['Approve', 'Reject', 'Refer to HR']) {
        const shown = await row.getByRole('button', { name }).first().isVisible();
        console.log(`Head: ${name} ${shown ? 'visible' : 'not visible'}`);
      }
    });

    // Print only for now: HR admin's view is under All Requests, like the Owner's.
    await asUser(USERS.hrAdmin, 'looks for the request on All Requests', async () => {
      await leave.peek(reason, USERS.hrAdmin.name, 'All Requests');
    });

    await asUser(USERS.supervisor, 'approves the request', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
    });

    await asUser(USERS.employee, 'sees the request approved', async () => {
      await leave.goto();
      await expect(leave.row(reason)).toContainText(/approved/i);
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
