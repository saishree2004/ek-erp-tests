import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER_NO_HEAD } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel } from '../pages/NotificationsPanel';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager and Engineering has NO head, so the request should go to the HR Admin.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, NO_MANAGER_NO_HEAD));

test('Scenario D2: no Supervisor, no Dept Head, HR Admin approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario D2'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('D2'); // picked by leave-plan for this run
  const { date } = day;
  // Notifications show only the leave date as YYYY-MM-DD, no AT- reason and no Morning/Afternoon, so this check is a date-level
  // signal only. Every row action below is keyed by the exact AT- reason.
  const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  console.log(`Leave date: ${day.display} (${ymd}), reason: ${reason}`);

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

    // Print only. With no team, the tab may be gone: report that as "tab not found", never as "cannot see".
    for (const user of [USERS.supervisor, USERS.head]) {
      await asUser(user, 'looks for the request on Team Requests', async () => {
        try {
          await leave.peek(reason, user.name, 'Team Requests');
        } catch (err) {
          if (!String(err).includes('tab not found')) throw err;
          console.log(`${user.name}: Team Requests: tab not found`);
        }
        await notifications.printFirst(3, user.name);
      });
    }

    await asUser(USERS.hrAdmin, 'finds the request and approves it on All Requests', async () => {
      const texts = await notifications.printFirst(3, USERS.hrAdmin.name);
      if (!texts.some((t) => t.includes(ymd))) throw new Error(`None of HR Admin's first 3 notifications mentions ${ymd} (date-level check, the notification has no reason)`);
      const buttons = await leave.peek(reason, USERS.hrAdmin.name, 'All Requests');
      await leave.peek(reason, USERS.hrAdmin.name, 'Team Requests').catch((err) => console.log(`${USERS.hrAdmin.name}: Team Requests: ${err}`));
      if (!buttons) throw new Error(`HR Admin cannot find ${reason} on All Requests`);
      if (!buttons.includes('Approve')) throw new Error(`HR Admin has no Approve for ${reason} on All Requests`);
      await leave.goto();
      await leave.tab('All Requests');
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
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
