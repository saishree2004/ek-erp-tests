import { test, expect } from '../fixtures';
import { LeavePage } from '../pages/LeavePage';
import { USERS } from '../support/testData';

// Last step of the leave flow (file name sorts last): no request this run created may still be Pending.
// "This run" = reasons AT-<stamp> with stamp >= LEAVE_RUN_START, set once in playwright.config.ts.
test('Leave flow end: nothing Pending from this run', async ({ page, asUser }) => {
  const start = process.env.LEAVE_RUN_START ?? '';
  expect(start, 'LEAVE_RUN_START set by playwright.config.ts').toMatch(/^\d{12}$/);
  const leave = new LeavePage(page);
  let pending: string[] = [];
  await asUser(USERS.employee, 'reads My Requests', async () => {
    await leave.goto();
    pending = await leave.pendingRows();
    console.log(`Annual leave balance: ${await leave.annualBalance()} days`);
  });
  const fromThisRun = pending.filter((t) => (t.match(/\bAT-(\d{12})\b/)?.[1] ?? '') >= start);
  console.log(`Pending rows: ${pending.length}, from this run (AT- stamp >= ${start}): ${fromThisRun.length}`);
  expect(fromThisRun, 'Pending requests left by this run').toEqual([]);
});
