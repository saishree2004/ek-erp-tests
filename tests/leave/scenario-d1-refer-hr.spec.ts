import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER, forcedFailure } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel, type Notification } from '../pages/NotificationsPanel';
import { dayKey, USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';
import { knownBug, openQuestion } from '../support/verdicts';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager, so Head is the approver and refers the request to HR.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, NO_MANAGER));

/** peek throws when the tab is missing; for a print-only look that reads as "not seen". */
const tabMissing = (err: unknown) => {
  if (!String(err).includes('tab not found')) throw err;
  return null;
};

test('Scenario D1: Head refers to HR, HR Admin approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario D1'); // read only, stops before any request
  forcedFailure('D1'); // FORCE_FAIL=D1: proves the teardown restore
  const reason = uniqueReason();
  const day = planSlot('D1'); // picked by leave-plan for this run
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

    await asUser(USERS.head, 'refers the request to HR', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await leave.referToHr(reason);
      // Confirmed rule: after "Refer to HR" the Head sees "Pending With HR" with no Approve, Reject or Refer to HR.
      const buttons = await leave.expectSees(reason, 'Head (after referral)', 'Team Requests', []);
      await expect(leave.row(reason)).toContainText(/Pending\s*With HR/); // "With HR" sits in its own element, so the text runs together
      const actions = buttons.filter((b) => ['Approve', 'Reject', 'Refer to HR'].includes(b));
      expect(actions, 'Head still has actions after referring to HR').toEqual([]);
    });

    await asUser(USERS.hrAdmin, 'is notified and approves on All Requests', async () => {
      await notifications.expectNew(USERS.hrAdmin.name, before[USERS.hrAdmin.name], 'Leave Request Referred to HR', ymd);
      await leave.expectSees(reason, USERS.hrAdmin.name, 'All Requests', ['Approve', 'Reject']);
      if (!(await leave.peek(reason, USERS.hrAdmin.name, 'Team Requests').catch(tabMissing))) {
        openQuestion('HR Admin does not see the referred request on Team Requests, only on All Requests (D1). Intended?');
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
      if (buttons.includes('Cancel leave')) openQuestion('Owner sees "Cancel leave" on the approved request (D1). May an admin cancel approved leave?');
      const items = await notifications.newItems(before[USERS.owner.name]);
      console.log(`${USERS.owner.name}: new notifications: ${items.join(' || ') || '(none)'}`);
      knownBug('BUG-002', items.some((t) => /leave/i.test(t) && t.includes(ymd)), 'Owner notified about the request while HR Admin is the approver (D1)');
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
