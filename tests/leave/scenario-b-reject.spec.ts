import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, BASELINE } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { dayKey, USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, BASELINE));

test('Scenario B: Supervisor rejects a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario B'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('B'); // picked by leave-plan for this run
  const ymd = dayKey(day.date); // notifications carry only the date, so they are compared against a baseline taken before the submit
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

  const before: Record<string, Notification[]> = {};
  for (const user of [USERS.hrAdmin, USERS.owner]) {
    await asUser(user, 'notification baseline (read only)', async () => {
      before[user.name] = await notifications.snapshot(user.name);
    });
  }

  let submitted = false;
  let rejected = false;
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

    // By design (row 6): HR Admin and Owner are not notified while the Supervisor is the approver. A notification fails the test.
    await asUser(USERS.hrAdmin, 'is not notified', async () => {
      await notifications.expectNoNew(USERS.hrAdmin.name, before[USERS.hrAdmin.name]);
    });
    await asUser(USERS.owner, 'is not notified', async () => {
      await notifications.expectNoNew(USERS.owner.name, before[USERS.owner.name]);
    });

    await asUser(USERS.supervisor, 'rejects the request', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await expect(await leave.expectOneRow(reason)).toContainText('Pending');
      await leave.reject(reason);
      rejected = true;
    });

    // Confirmed rule: once decided, the Owner and HR Admin see the row on All Requests with no Approve or Reject.
    for (const user of [USERS.owner, USERS.hrAdmin]) {
      await asUser(user, 'sees the decided request without Approve or Reject', async () => {
        await leave.expectDecided(reason, user.name);
      });
    }

    await asUser(USERS.employee, 'sees the request rejected', async () => {
      await leave.goto();
      // "by Supervisor" sits on its own line, so the text may run together.
      await expect(leave.row(reason)).toContainText(/Rejected\s*by Supervisor/);
      await leave.expectBalance(balance, 'after rejection (a rejected request uses none)');
      // "Leave Request Rejected" carries no date, so only the baseline tells it apart from older ones.
      await notifications.expectNew(USERS.employee.name, employeeBefore, 'Leave Request Rejected');
    });
  } catch (err) {
    // A rejected request needs no cleanup; only a still-Pending one is cancelled.
    if (submitted && !rejected) {
      await asUser(USERS.employee, 'cleanup: cancels its own pending request', () => leave.cancelOwn(reason)).catch(
        (cleanupErr) => console.log(`Cleanup failed, request may be left: ${reason}\n${cleanupErr}`),
      );
    }
    throw err;
  }
});
