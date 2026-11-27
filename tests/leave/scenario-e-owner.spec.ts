import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER_NO_HEAD, testRoleIn } from '../setup/flowState';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel } from '../pages/NotificationsPanel';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager, Engineering has NO head; Test's role is employee (set by hand on Platform),
// so the request should go to the Owner.
test.beforeAll(async ({ browser }) => {
  // Test's role is still changed by hand on Platform: skip E loudly unless Test is already employee.
  const role = await testRoleIn(browser);
  const why = `Test is ${role}, swap to employee on Platform to run E`;
  if (role !== 'employee') console.log(`SKIPPED Scenario E: ${why}`); // the list reporter shows a skip without its reason
  test.skip(role !== 'employee', why);
  await applyOrgStateIn(browser, NO_MANAGER_NO_HEAD);
});

test('Scenario E: nobody on the reporting line, Owner approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'employee', 'Scenario E'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('E'); // picked by leave-plan for this run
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
    // Test is left out: Test has no role, lands on /onboarding.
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

    await asUser(USERS.owner, 'finds the request and approves it on All Requests', async () => {
      const texts = await notifications.printFirst(3, USERS.owner.name);
      if (!texts.some((t) => t.includes(ymd))) throw new Error(`None of the Owner's first 3 notifications mentions ${ymd} (date-level check, the notification has no reason)`);
      const buttons = await leave.peek(reason, USERS.owner.name, 'All Requests');
      if (!buttons) throw new Error(`Owner cannot find ${reason} on All Requests`);
      if (!buttons.includes('Approve')) throw new Error(`Owner has no Approve for ${reason} on All Requests`);
      await leave.goto();
      await leave.tab('All Requests');
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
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
