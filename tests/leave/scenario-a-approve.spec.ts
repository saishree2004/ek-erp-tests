import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, BASELINE } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { dayKey, USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { LEAVE_RUN_OFF, openQuestion } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, BASELINE));

test('Scenario A: Supervisor approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario A'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('A'); // picked by leave-plan for this run
  const ymd = dayKey(day.date); // notifications carry only the date, so they are compared against a baseline taken before the submit
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

  const before: Record<string, Notification[]> = {};
  for (const user of [USERS.supervisor, USERS.hrAdmin, USERS.owner]) {
    await asUser(user, 'notification baseline (read only)', async () => {
      before[user.name] = await notifications.snapshot(user.name);
    });
  }

  let submitted = false;
  let approved = false;
  let employeeBefore: Notification[] = [];
  let balance = NaN;
  try {
    await asUser(USERS.employee, 'requests a half day of Annual leave', async () => {
      await leave.goto();
      balance = await leave.requireAnnualBalance();
      employeeBefore = await notifications.snapshot(USERS.employee.name);
      submitted = true;
      await leave.requestLeave(day, reason, day.period);
      await expect(leave.row(reason)).toContainText('Pending');
    });

    await asUser(USERS.supervisor, 'finds the request on Team Requests', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await expect(await leave.expectOneRow(reason)).toContainText('Pending');
      await notifications.expectNew(USERS.supervisor.name, before[USERS.supervisor.name], 'New Leave Request', ymd);
    });

    // By design (row 6): the Owner is not notified while the Supervisor is the approver. A notification fails the test.
    await asUser(USERS.owner, 'sees the request on All Requests, not notified', async () => {
      await leave.goto();
      await leave.tab('All Requests');
      await leave.search(reason);
      const row = await leave.expectOneRow(reason);
      await expect(row).toContainText('Pending');
      // Visibility only. The Owner never clicks Approve or Reject.
      await expect(row.getByRole('button', { name: 'Approve' })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Reject' })).toBeVisible();
      await notifications.expectNoNew(USERS.owner.name, before[USERS.owner.name]);
    });

    // By design: Head sees Engineering's requests on Team Requests. Whether Head may act while the Supervisor is the approver is open. Click nothing.
    await asUser(USERS.head, 'sees the request on Team Requests', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      const row = await leave.expectOneRow(reason);
      await expect(row).toContainText('Pending');
      const shown: string[] = [];
      for (const name of ['Approve', 'Reject', 'Refer to HR']) {
        if (await row.getByRole('button', { name }).first().isVisible()) shown.push(name);
      }
      console.log(`Head: buttons: ${shown.join(' | ') || '(none)'}`);
      if (shown.length) openQuestion(`Head sees ${shown.join(', ')} on Team Requests while the Supervisor is the approver (A). May the Head act on it?`);
    });

    // By design: HR Admin sees every request on All Requests and is not notified (row 6). Whether HR Admin may act while
    // the Supervisor is the approver is open. Click nothing.
    await asUser(USERS.hrAdmin, 'sees the request on All Requests, not notified', async () => {
      const buttons = await leave.expectSees(reason, USERS.hrAdmin.name, 'All Requests', []);
      const actions = buttons.filter((b) => ['Approve', 'Reject'].includes(b));
      if (actions.length) openQuestion(`HR Admin sees ${actions.join(', ')} on All Requests while the Supervisor is the approver (A). May HR Admin act on it?`);
      await notifications.expectNoNew(USERS.hrAdmin.name, before[USERS.hrAdmin.name]);
    });

    await asUser(USERS.supervisor, 'approves the request', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
    });

    // Confirmed rule: once decided, the Owner and HR Admin see the row on All Requests with no Approve or Reject.
    for (const user of [USERS.owner, USERS.hrAdmin]) {
      await asUser(user, 'sees the decided request without Approve or Reject', async () => {
        await leave.expectDecided(reason, user.name);
      });
    }

    await asUser(USERS.employee, 'sees the request approved', async () => {
      await leave.goto();
      await expect(leave.row(reason)).toContainText(/approved/i);
      await leave.expectBalance(balance - 0.5, 'after approval');
      await notifications.expectNew(USERS.employee.name, employeeBefore, 'Leave Request Approved', ymd);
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
