import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER_NO_HEAD, setTestRoleIn } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { dayKey, USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Setup (beforeAll, also when run alone): Test's role becomes employee (setTestRole on Platform), Approval Flow's contract
// has NO manager, Engineering has NO head, so the request should go to the Owner. afterAll puts Test back to hr_admin
// even when E fails; leave-restore does it again if the run dies in between.
test.beforeAll(async ({ browser }) => {
  await setTestRoleIn(browser, 'employee');
  await applyOrgStateIn(browser, NO_MANAGER_NO_HEAD);
});

test.afterAll(async ({ browser }) => {
  await setTestRoleIn(browser, 'hr_admin');
});

test('Scenario E: nobody on the reporting line, Owner approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'employee', 'Scenario E'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('E'); // picked by leave-plan for this run
  const ymd = dayKey(day.date); // notifications carry only the date, so they are compared against a baseline taken before the submit
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

  const before: Record<string, Notification[]> = {};
  for (const user of [USERS.supervisor, USERS.head, USERS.owner]) {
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

    // Confirmed: off the reporting line, Supervisor and Head cannot see the request ("tab not found" counts) and are not notified.
    for (const user of [USERS.supervisor, USERS.head]) {
      await asUser(user, 'cannot see the request', async () => {
        await leave.expectCannotSee(reason, user.name, 'Team Requests');
        await notifications.expectNoNew(user.name, before[user.name]);
      });
    }

    // Test is an employee in E: it must not see another employee's request on either tab.
    await asUser(USERS.hrAdmin, 'as employee, cannot see the request', async () => {
      await leave.expectCannotSee(reason, USERS.hrAdmin.name, 'All Requests');
      await leave.expectCannotSee(reason, USERS.hrAdmin.name, 'Team Requests');
    });

    await asUser(USERS.owner, 'is notified and approves on All Requests', async () => {
      await notifications.expectNew(USERS.owner.name, before[USERS.owner.name], 'New Leave Request', ymd);
      await leave.expectSees(reason, USERS.owner.name, 'All Requests', ['Approve', 'Reject']);
      await leave.goto();
      await leave.tab('All Requests');
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
      await leave.expectDecided(reason, USERS.owner.name); // confirmed rule: no Approve or Reject once decided
    });

    await asUser(USERS.employee, 'sees the request approved', async () => {
      await leave.goto();
      await expect(leave.row(reason)).toContainText(/approved/i);
      console.log(`Employee: row: ${(await leave.row(reason).first().innerText()).replace(/\s+/g, ' ')}`);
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
