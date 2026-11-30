import { test } from '../fixtures';
import { LeavePage } from '../pages/LeavePage';
import { USERS, uniqueReason, type LeaveDate } from '../support/testData';

// Writes to the ERP (submits leave and uses Annual balance): runs only with ALLOW_LIVE_PROBE=1.
test.skip(process.env.ALLOW_LIVE_PROBE !== '1', "Writes to the ERP (submits leave and uses Annual balance). Run: ALLOW_LIVE_PROBE=1 npm run probe:date-probe");

// One-off probes: what dates and half-day pairs does the ERP accept? Every request made here is cancelled.
// Run by path only: npm run probe:date-probe

const asLeaveDate = (date: Date): LeaveDate => ({
  date,
  display: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
});

/** The n-th working day after today, with a Sunday to Friday work week (Saturday off). */
function workingDaysAhead(n: number, today = new Date()): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  while (n > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 6) n--;
  }
  return d;
}

/** The first Sunday at least 7 days after today, so "Sunday" is tested apart from short notice. */
function laterSunday(today = new Date()): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
  while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
  return d;
}

test('Probe: date rules and Morning plus Afternoon on one date', async ({ page, asUser }) => {
  const leave = new LeavePage(page);
  const created: string[] = [];
  const results: string[] = [];

  const attempt = async (label: string, day: LeaveDate, halfDay: 'Morning' | 'Afternoon') => {
    const reason = uniqueReason();
    await asUser(USERS.employee, `probe: ${label}`, async () => {
      await leave.goto();
      try {
        await leave.requestLeave(day, reason, halfDay);
        created.push(reason);
        const row = (await leave.row(reason).first().innerText()).replace(/\s+/g, ' ');
        results.push(`${label} (${day.display}, ${halfDay}): ACCEPTED, ${reason}, row: ${row}`);
      } catch (err) {
        results.push(`${label} (${day.display}, ${halfDay}): NOT ACCEPTED, ${String(err).split('\n')[0]}`);
      }
    });
  };

  try {
    const pair = asLeaveDate(new Date(2026, 11, 16)); // Wed Dec 16, 2026: no known request, before the contract end.
    await attempt('Pair, Morning', pair, 'Morning');
    await attempt('Pair, Afternoon same date', pair, 'Afternoon');
    await attempt('3 working days ahead', asLeaveDate(workingDaysAhead(3)), 'Morning');
    await attempt('Sunday', asLeaveDate(laterSunday()), 'Morning');
  } finally {
    if (created.length) {
      await asUser(USERS.employee, 'cleanup: cancels the probe requests', async () => {
        for (const reason of created) await leave.cancelOwn(reason);
      }).catch((err) => console.log(`Cleanup failed, requests may be left: ${created.join(', ')}\n${err}`));
    }
    console.log(['Probe results:', ...results].join('\n  '));
  }
});
