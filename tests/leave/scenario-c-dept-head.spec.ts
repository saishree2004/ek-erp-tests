import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER } from '../setup/flowState';
import { ApprovalsPage } from '../pages/ApprovalsPage';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { dayKey, USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { knownBug } from '../support/verdicts';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Opt in with C_PEEK_ONLY=1: stops after the visibility checks and cancels the request, so no balance is spent. Default: Head approves.
const PEEK_ONLY = process.env.C_PEEK_ONLY === '1';

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager, so the request should go to the Dept Head.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, NO_MANAGER));

test('Scenario C: no manager, Dept Head approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario C'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('C'); // picked by leave-plan for this run
  const ymd = dayKey(day.date); // notifications carry only the date, so they are compared against a baseline taken before the submit
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  const approvals = new ApprovalsPage(page);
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

    // Confirmed rule: a Supervisor who is not the employee's manager cannot see the request.
    await asUser(USERS.supervisor, 'cannot see the request', async () => {
      await leave.expectCannotSee(reason, USERS.supervisor.name, 'Team Requests');
      await notifications.expectNoNew(USERS.supervisor.name, before[USERS.supervisor.name]);
    });

    await asUser(USERS.head, 'is notified and sees the request on Team Requests', async () => {
      await notifications.expectNew(USERS.head.name, before[USERS.head.name], 'New Leave Request', ymd);
      await leave.expectSees(reason, USERS.head.name, 'Team Requests', ['Approve']);
      await approvals.openInbox();
      const item = approvals.inboxItem(reason);
      await item.first().waitFor({ timeout: 5_000 }).catch(() => {});
      const listed = (await item.count()) > 0;
      const empty = await page.getByText('Nothing is waiting on you.').isVisible();
      console.log(`Head: Approvals inbox: reason ${listed ? 'listed' : 'not listed'}${empty ? ' ("Nothing is waiting on you.")' : ''}`);
      knownBug('BUG-001', !listed, "Head's Approvals Inbox does not list a request waiting on the Head");
    });

    // By design: HR Admin and Owner see every request on All Requests with Approve and Reject, and are not notified while the Head is the approver.
    for (const user of [USERS.hrAdmin, USERS.owner]) {
      await asUser(user, 'sees the request on All Requests, not notified', async () => {
        await leave.expectSees(reason, user.name, 'All Requests', ['Approve', 'Reject']);
        await notifications.expectNoNew(user.name, before[user.name]);
      });
    }

    if (PEEK_ONLY) {
      await asUser(USERS.employee, 'cleanup: cancels its own pending request (peek-only run)', () => leave.cancelOwn(reason));
      console.log('PEEK_ONLY: stopped after the visibility checks, no approval');
      return;
    }

    await asUser(USERS.head, 'approves the request', async () => {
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
