import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, BASELINE } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';

test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, BASELINE));

test('Scenario B: Supervisor rejects a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario B'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('B'); // picked by leave-plan for this run
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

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

    await asUser(USERS.supervisor, 'rejects the request', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await expect(await leave.expectOneRow(reason)).toContainText('Pending');
      await leave.reject(reason);
      rejected = true;
    });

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
