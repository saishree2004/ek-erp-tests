import { test } from '../fixtures';
import { LeavePage } from '../pages/LeavePage';
import { allocateSlots, FLOW_SLOTS, MIN_ANNUAL_BALANCE, savePlan, takenSlots } from '../support/slots';
import { displayDate, USERS } from '../support/testData';
import { readContractEnd } from './orgSetup';

// Project "leave-plan": read only, creates nothing. First step of "npm run test:leave", and all of "npm run test:leave:plan".
// Picks a free half-day slot per scenario and stops when the balance is too low or the contract ends too soon.
test('Leave flow plan: free dates and balance (read only)', async ({ page, asUser }) => {
  let contractEnd = new Date(NaN);
  await asUser(USERS.owner, "reads Approval Flow's contract end (read only)", async () => {
    contractEnd = await readContractEnd(page);
  });
  let rows: string[] = [];
  let balance = NaN;
  await asUser(USERS.employee, 'reads My Requests and the Annual leave balance (read only)', async () => {
    const leave = new LeavePage(page);
    await leave.goto();
    balance = await leave.annualBalance();
    rows = await leave.allRows();
  });

  const taken = takenSlots(rows);
  console.log(`Contract end: ${displayDate(contractEnd)}. My Requests: ${rows.length} rows, ${taken.size} half-day slots taken (Pending or Approved).`);
  console.log(`Annual leave balance: ${balance} days (the flow needs at least ${MIN_ANNUAL_BALANCE}).`);
  const plan = allocateSlots(FLOW_SLOTS, taken, contractEnd);
  console.log(['Slots for this run:', ...FLOW_SLOTS.map((n) => `${n}: ${plan.slots[n].display} ${plan.slots[n].period}`)].join('\n  '));
  console.log(`Free half-day slots left up to the contract end after this run: ${plan.remaining}`);
  if (!(balance >= MIN_ANNUAL_BALANCE)) {
    throw new Error(`Annual leave balance is ${balance} days, the flow needs at least ${MIN_ANNUAL_BALANCE}. Top up Approval Flow's Annual leave, then rerun.`);
  }
  savePlan(plan, balance);
});
