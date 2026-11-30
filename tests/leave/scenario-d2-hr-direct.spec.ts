import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER_NO_HEAD } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { dayKey, USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { knownBug, openQuestion } from '../support/verdicts';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager and Engineering has NO head, so the request should go to the HR Admin.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, NO_MANAGER_NO_HEAD));

/** peek throws when the tab is missing; for a print-only look that reads as "not seen". */
const tabMissing = (err: unknown) => {
  if (!String(err).includes('tab not found')) throw err;
  return null;
};

test('Scenario D2: no Supervisor, no Dept Head, HR Admin approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario D2'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('D2'); // picked by leave-plan for this run
  const ymd = dayKey(day.date); // notifications carry only the date, so they are compared against a baseline taken before the submit
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} ${day.period}, reason: ${reason}`);

  const before: Record<string, Notification[]> = {};
  for (const user of [USERS.supervisor, USERS.head, USERS.hrAdmin, USERS.owner]) {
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

    await asUser(USERS.hrAdmin, 'is notified and approves on All Requests', async () => {
      await notifications.expectNew(USERS.hrAdmin.name, before[USERS.hrAdmin.name], 'New Leave Request', ymd);
      await leave.expectSees(reason, USERS.hrAdmin.name, 'All Requests', ['Approve', 'Reject']);
      if (!(await leave.peek(reason, USERS.hrAdmin.name, 'Team Requests').catch(tabMissing))) {
        openQuestion('HR Admin does not see the request on Team Requests, only on All Requests (D2). Intended?');
      }
      await leave.goto();
      await leave.tab('All Requests');
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
      await leave.expectDecided(reason, USERS.hrAdmin.name); // confirmed rule: no Approve or Reject once decided
    });

    // The Owner never clicks Approve, Reject or Cancel leave. Confirmed rule: no Approve or Reject once decided.
    await asUser(USERS.owner, 'sees the decided request and the bell', async () => {
      const buttons = await leave.expectDecided(reason, USERS.owner.name);
      if (buttons.includes('Cancel leave')) openQuestion('Owner sees "Cancel leave" on the approved request (D2). May an admin cancel approved leave?');
      const items = await notifications.newItems(before[USERS.owner.name]);
      console.log(`${USERS.owner.name}: new notifications: ${items.join(' || ') || '(none)'}`);
      knownBug('BUG-002', items.some((t) => /leave/i.test(t) && t.includes(ymd)), 'Owner notified about the request while HR Admin is the approver (D2)');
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
