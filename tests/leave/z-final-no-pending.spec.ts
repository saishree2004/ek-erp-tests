import { test, expect } from '../fixtures';
import { LeavePage } from '../pages/LeavePage';
import { USERS } from '../support/testData';
import { planBalance } from '../support/slots';
import { LEAVE_RUN_OFF } from '../support/verdicts';

test.skip(process.env.ALLOW_LEAVE_RUN !== '1', LEAVE_RUN_OFF);

// Last step of the leave flow (file name sorts last): no request this run created may still be Pending, and the balance
// must equal the plan's start balance minus 0.5 per half day this run actually got approved.
// "This run" = reasons AT-<stamp> with stamp >= LEAVE_RUN_START, set once in playwright.config.ts.
test('Leave flow end: nothing Pending from this run, balance matches the approvals', async ({ page, asUser }) => {
  const start = process.env.LEAVE_RUN_START ?? '';
  expect(start, 'LEAVE_RUN_START set by playwright.config.ts').toMatch(/^\d{12}$/);
  const startBalance = planBalance();
  const leave = new LeavePage(page);
  let rows: string[] = [];
  await asUser(USERS.employee, 'reads My Requests and the balance', async () => {
    await leave.goto();
    rows = (await leave.allRows()).filter((t) => (t.match(/\bAT-(\d{12})\b/)?.[1] ?? '') >= start);
    const pending = rows.filter((t) => /\bPending\b/.test(t));
    const approved = rows.filter((t) => /\bApproved\b/.test(t));
    console.log(`Rows from this run (AT- stamp >= ${start}): ${rows.length}, pending ${pending.length}, approved ${approved.length}`);
    expect(pending, 'Pending requests left by this run').toEqual([]);
    for (const row of approved) expect(row, 'every approved request this run is a half day').toContain('0.5 (');
    await leave.expectBalance(startBalance - 0.5 * approved.length, `at the end of the run (start ${startBalance}, ${approved.length} approved)`);
  });
});
