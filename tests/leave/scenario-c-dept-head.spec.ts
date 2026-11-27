import { test, expect } from '../fixtures';
import { requireTestRole } from '../setup/orgSetup';
import { applyOrgStateIn, NO_MANAGER } from '../setup/flowState';
import { ApprovalsPage } from '../pages/ApprovalsPage';
import { LeavePage } from '../pages/LeavePage';
import { NotificationsPanel } from '../pages/NotificationsPanel';
import { USERS, uniqueReason } from '../support/testData';
import { planSlot } from '../support/slots';

// Opt in with C_PEEK_ONLY=1: stops after the 4 visibility peeks and cancels the request, so no balance is spent. Default: Head approves.
const PEEK_ONLY = process.env.C_PEEK_ONLY === '1';

// Setup (beforeAll, also when run alone): Approval Flow's contract has NO manager, so the request should go to the Dept Head.
test.beforeAll(async ({ browser }) => applyOrgStateIn(browser, NO_MANAGER));

test('Scenario C: no manager, Dept Head approves a half day of Annual leave', async ({ page, asUser }) => {
  await requireTestRole(page, 'hr_admin', 'Scenario C'); // read only, stops before any request
  const reason = uniqueReason();
  const day = planSlot('C'); // picked by leave-plan for this run
  const leave = new LeavePage(page);
  const notifications = new NotificationsPanel(page);
  const approvals = new ApprovalsPage(page);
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

    // Print only, no visibility asserts yet, except Head must see it.
    const peeks = [
      { user: USERS.supervisor, tab: 'Team Requests' },
      { user: USERS.head, tab: 'Team Requests' },
      { user: USERS.hrAdmin, tab: 'All Requests' },
      { user: USERS.owner, tab: 'All Requests' },
    ] as const;
    for (const { user, tab } of peeks) {
      await asUser(user, `looks for the request on ${tab}`, async () => {
        const seen = await leave.peek(reason, user.name, tab);
        await notifications.printFirst(3, user.name);
        if (user !== USERS.head) return;
        // Head only: also report the Approvals inbox (print only), then stop if Team Requests had no row.
        await approvals.openInbox();
        const item = approvals.inboxItem(reason);
        await item.first().waitFor({ timeout: 5_000 }).catch(() => {});
        const listed = (await item.count()) > 0;
        const empty = await page.getByText('Nothing is waiting on you.').isVisible();
        console.log(`Head: Approvals inbox: reason ${listed ? 'listed' : 'not listed'}${empty ? ' ("Nothing is waiting on you.")' : ''}`);
        if (!seen) throw new Error(`Head cannot see ${reason} on Team Requests`);
      });
    }

    if (PEEK_ONLY) {
      await asUser(USERS.employee, 'cleanup: cancels its own pending request (peek-only run)', () => leave.cancelOwn(reason));
      console.log('PEEK_ONLY: stopped after the 4 visibility peeks, no approval');
      return;
    }

    await asUser(USERS.head, 'approves the request', async () => {
      await leave.gotoTeamRequests();
      await leave.search(reason);
      await leave.approve(reason);
      approved = true;
    });

    await asUser(USERS.employee, 'sees the request approved', async () => {
      await leave.goto();
      await expect(leave.row(reason)).toContainText(/approved/i);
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
