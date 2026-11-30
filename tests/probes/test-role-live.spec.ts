import { expect, test, type Page } from '@playwright/test';
import { Impersonation } from '../pages/Impersonation';
import { USERS } from '../support/testData';
import { readMembership, setTestRole } from '../setup/orgSetup';

// Writes to the ERP (changes Test's role on Platform): runs only with ALLOW_LIVE_PROBE=1.
test.skip(process.env.ALLOW_LIVE_PROBE !== '1', "Writes to the ERP (changes Test's role on Platform). Run: ALLOW_LIVE_PROBE=1 npm run probe:test-role-live");

// LIVE, no leave: Test hr_admin -> employee -> hr_admin on Platform, reading Users & Roles back after each step, and
// checking Test's employee record (HR > Employees, as Owner, read only) is still Active and unchanged after each re-add.
// On any failure it runs setTestRole('hr_admin') (the restore), except with FORCE_FAIL=after-remove (kill test): then it
// stops right after the first remove and npm run test:leave:restore must put Test back.
// Run by path only: npm run probe:test-role-live

/** Test's row on HR > Employees as text (Emp ID, Name, Email, Phone, Status, Join Date), read as Owner. */
async function employeeRow(page: Page): Promise<string> {
  const imp = new Impersonation(page);
  await imp.start(USERS.owner.email);
  try {
    await page.goto('/hr/employees');
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: USERS.hrAdmin.email, exact: true }) });
    await expect(row, "one HR > Employees row for Test's email").toHaveCount(1);
    return (await row.innerText()).replace(/\s+/g, ' ').trim();
  } finally {
    await imp.exit();
  }
}

test('Probe: Test role round trip on Platform (live, no leave)', async ({ page }) => {
  const show = async (label: string) => console.log(`${label}: ${JSON.stringify(await readMembership(page, USERS.hrAdmin))}`);
  const record = await employeeRow(page);
  console.log(`Employee record before: ${record}`);
  expect(record).toContain('Active');
  const checkRecord = async (label: string) => {
    const now = await employeeRow(page);
    console.log(`Employee record ${label}: ${now === record ? 'unchanged' : now}`);
    expect(now, `employee record ${label}`).toBe(record);
  };
  await show('Before');
  try {
    await setTestRole(page, USERS.hrAdmin, 'employee');
    await show('After employee');
    await checkRecord('after employee re-add');
    await setTestRole(page, USERS.hrAdmin, 'hr_admin');
    await show('After hr_admin');
    await checkRecord('after hr_admin re-add');
  } catch (err) {
    if (process.env.FORCE_FAIL !== 'after-remove') {
      console.log(`Round trip failed, restoring Test to hr_admin: ${err}`);
      await setTestRole(page, USERS.hrAdmin, 'hr_admin');
      await show('After restore');
    }
    throw err;
  }
});
