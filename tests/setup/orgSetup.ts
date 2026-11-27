import { expect, type Locator, type Page } from '@playwright/test';
import { USERS, type TestUser } from '../support/testData';
import { englishDates } from '../support/slots';
import { closeSelectList } from '../support/antSelect';

/**
 * Org setup helpers for the leave flow. HARD SCOPE (see FLOW.md "Hard scope"):
 * - tenant EK Demo Services only; users Approval Flow, Supervisor, Test, Head, Owner only;
 * - contract: only Approval Flow's current contract, only its Manager field (Supervisor <-> none);
 * - department: only Engineering, only its head field (Head <-> none);
 * - role: only Test's EK Demo Services membership (HR Admin <-> Employee), never another membership.
 * Every helper checks the allowlist before it touches the page, and asserts the active tenant before any write.
 */

export const ALLOWED_TENANT = 'EK Demo Services';
export const ALLOWED_TENANT_SLUG = 'ekdemo-services';
export const ALLOWED_USERS: readonly TestUser[] = [USERS.employee, USERS.supervisor, USERS.hrAdmin, USERS.head, USERS.owner];

const CONTRACT_EMPLOYEE = USERS.employee;
const CONTRACT_MANAGER = USERS.supervisor;
const DEPARTMENT = 'Engineering';
const DEPARTMENT_HEAD = USERS.head;
const ROLE_USER = USERS.hrAdmin;

export class ScopeError extends Error {}

const describe = (user: { name?: string; email?: string } | null | undefined) =>
  user ? `${user.name ?? '?'} <${user.email ?? '?'}>` : String(user);

/** Throws unless the user is on ALLOWED_USERS, matched by email. */
export function assertAllowedUser(user: { email?: string } | null | undefined): asserts user is TestUser {
  if (!user || !ALLOWED_USERS.some((u) => u.email === user.email)) {
    throw new ScopeError(`Out of scope: user ${describe(user)} is not on ALLOWED_USERS`);
  }
}

/** Throws unless the tenant is ALLOWED_TENANT. */
export function assertAllowedTenant(tenant: string): void {
  if (tenant !== ALLOWED_TENANT) throw new ScopeError(`Out of scope: tenant "${tenant}" is not ${ALLOWED_TENANT}`);
}

function assertSame(what: string, got: { email?: string } | null | undefined, want: TestUser): void {
  assertAllowedUser(got);
  if (got.email !== want.email) throw new ScopeError(`Out of scope: ${what} must be ${describe(want)}, got ${describe(got)}`);
}

/**
 * Asserts the tenant shown in the UI is EK Demo Services. Called before every write.
 * Reads the tenant chip in the top header (probe tests/probes/org-dialogs.spec.ts, 27 Nov 2026: header > span.sm:flex > span.truncate).
 * shortcut: the chip is hidden below the sm breakpoint, so this needs a desktop viewport (the chromium project has one).
 */
export async function assertActiveTenant(page: Page): Promise<void> {
  const chip = page.locator('header.ant-layout-header span[class~="sm:flex"] > span.truncate');
  await chip.first().waitFor({ timeout: 15_000 });
  const shown = (await chip.allInnerTexts()).map((t) => t.trim());
  if (shown.length !== 1 || shown[0] !== ALLOWED_TENANT) {
    throw new ScopeError(`Out of scope: active tenant shows ${JSON.stringify(shown)}, expected "${ALLOWED_TENANT}"`);
  }
}

const clean = (t: string) => t.replace(/\s+/g, ' ').trim();

/** The antd select holding the input with this id (Manager: manager_pick, Head: head_employee_id). */
const selectById = (dialog: Locator, id: string) => dialog.locator(`.ant-select:has(input#${id})`);

/** The text the select shows, or null when it is empty. */
async function readSelect(select: Locator): Promise<string | null> {
  const content = select.locator('.ant-select-content');
  const filled = await content.evaluate((el) => el.classList.contains('ant-select-content-has-value'));
  return filled ? clean(await content.innerText()) : null;
}

/** Closes a dialog with Cancel only; never saves. */
async function cancelDialog(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
}

/**
 * Clears the select (want null) or picks the one option that names `want` by email, else by exact name.
 * Stops without picking if that is not exactly one option, so a non-test person is never chosen.
 */
async function pickInSelect(page: Page, select: Locator, id: string, want: TestUser | null): Promise<void> {
  if (want === null) {
    await select.hover();
    await select.locator('.ant-select-clear').click();
  } else {
    await select.locator(`input#${id}`).click();
    await select.locator(`input#${id}`).fill(want.name);
    const options = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
    await options.first().waitFor();
    const byEmail = options.filter({ hasText: want.email });
    const pick = (await byEmail.count()) > 0 ? byEmail : options.filter({ hasText: new RegExp(`^\\s*${want.name}\\s*$`) });
    const n = await pick.count();
    if (n !== 1) throw new Error(`Expected exactly one option for ${want.name} <${want.email}>, found ${n}; nothing picked`);
    await pick.click();
    await closeSelectList(page, want.name);
  }
  const shown = await readSelect(select);
  const ok = want === null ? shown === null : shown !== null && (shown.includes(want.email) || shown === want.name);
  if (!ok) throw new Error(`Field shows ${JSON.stringify(shown)} after picking ${want ? want.name : 'none'}; nothing saved`);
}

const matches = (shown: string | null, want: TestUser | null) =>
  want === null ? shown === null : shown !== null && (shown.includes(want.email) || shown === want.name);

/** Opens "Edit Contract" on Approval Flow's Active contract (first cell "Employee") and checks the Employee field is Approval Flow. */
async function openContractDialog(page: Page): Promise<Locator> {
  await page.goto('/hr/contracts');
  // Cell texts run together in textContent ("EmployeeFull-Time..."), so match the start, then Active.
  const row = page.getByRole('row').filter({ hasText: /^\s*Employee/ }).filter({ hasText: 'Active' });
  await expect(row, 'one Active contract row for Employee (Approval Flow)').toHaveCount(1);
  await row.locator('button:has(.anticon-more)').click();
  // The icon adds "edit" to the accessible name, so match the text. Sidebar links are menuitems too; none reads "Edit".
  const edit = page.getByRole('menuitem').filter({ hasText: /^\s*Edit\s*$/ });
  await expect(edit).toHaveCount(1);
  await edit.click();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Edit Contract' });
  await expect(dialog).toBeVisible();
  const employee = await dialog.locator('.ant-form-item').filter({ has: page.locator('label', { hasText: /^Employee$/ }) }).innerText();
  if (!/\bEmployee\b/.test(employee)) {
    await cancelDialog(dialog);
    throw new ScopeError(`Out of scope: Edit Contract is for "${clean(employee)}", not Approval Flow's record "Employee"`);
  }
  return dialog;
}

/** Opens "Edit Engineering" from the pencil on the row whose cell is exactly Engineering. */
async function openDepartmentDialog(page: Page): Promise<Locator> {
  await page.goto('/hr/departments');
  const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: DEPARTMENT, exact: true }) });
  await expect(row, `one ${DEPARTMENT} row`).toHaveCount(1);
  await row.locator('button:has(.anticon-edit)').click();
  const dialog = page.getByRole('dialog').filter({ hasText: `Edit ${DEPARTMENT}` });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Shared flow: read, change only if different, assert tenant, save, reopen and read back. */
async function setField(
  page: Page,
  what: string,
  open: (page: Page) => Promise<Locator>,
  id: string,
  saveButton: string,
  want: TestUser | null,
): Promise<void> {
  let dialog = await open(page);
  const before = await readSelect(selectById(dialog, id));
  if (matches(before, want)) {
    await cancelDialog(dialog);
    console.log(`${what}: already ${before ?? 'none'}, no change`);
    return;
  }
  await pickInSelect(page, selectById(dialog, id), id, want);
  await assertActiveTenant(page);
  await dialog.getByRole('button', { name: saveButton, exact: true }).click();
  await expect(dialog).toBeHidden();
  dialog = await open(page);
  const after = await readSelect(selectById(dialog, id));
  await cancelDialog(dialog);
  if (!matches(after, want)) throw new Error(`${what}: saved ${want ? want.name : 'none'} but it reads back ${JSON.stringify(after)}`);
  console.log(`${what}: ${before ?? 'none'} -> ${after ?? 'none'}`);
}

/** Reads Approval Flow's contract Manager (shown text, or null). Opens the dialog and closes it with Cancel. */
export async function readContractManager(page: Page): Promise<string | null> {
  const dialog = await openContractDialog(page);
  const shown = await readSelect(selectById(dialog, 'manager_pick'));
  await cancelDialog(dialog);
  return shown;
}

/**
 * Read only, as Owner: Approval Flow's contract end, read from its Active row on /hr/contracts. Opens nothing.
 * shortcut: takes the latest English date in the row as the end; read the Edit Contract dialog if the row ever shows a later date.
 */
export async function readContractEnd(page: Page): Promise<Date> {
  await page.goto('/hr/contracts');
  await assertActiveTenant(page);
  const row = page.getByRole('row').filter({ hasText: /^\s*Employee/ }).filter({ hasText: 'Active' });
  await expect(row, 'one Active contract row for Employee (Approval Flow)').toHaveCount(1);
  const text = clean(await row.innerText());
  const dates = englishDates(text);
  if (dates.length === 0) throw new Error(`No date in Approval Flow's contract row: ${text}`);
  return new Date(Math.max(...dates.map(Number)));
}

/** Reads Engineering's head (shown text, or null). Opens the dialog and closes it with Cancel. */
export async function readDeptHead(page: Page): Promise<string | null> {
  const dialog = await openDepartmentDialog(page);
  const shown = await readSelect(selectById(dialog, 'head_employee_id'));
  await cancelDialog(dialog);
  return shown;
}

/** Approval Flow's current contract: Manager = Supervisor, or none. Reads first, changes only if different. */
export async function setContractManager(page: Page, employee: TestUser, manager: TestUser | null): Promise<void> {
  assertSame('contract employee', employee, CONTRACT_EMPLOYEE);
  if (manager !== null) assertSame('contract manager', manager, CONTRACT_MANAGER);
  await assertActiveTenant(page);
  await setField(page, 'Contract manager', openContractDialog, 'manager_pick', 'Update', manager);
}

/** Engineering's head of department: Head, or none. Reads first, changes only if different. */
export async function setDeptHead(page: Page, department: string, head: TestUser | null): Promise<void> {
  if (department !== DEPARTMENT) throw new ScopeError(`Out of scope: department "${department}" is not ${DEPARTMENT}`);
  if (head !== null) assertSame('department head', head, DEPARTMENT_HEAD);
  await assertActiveTenant(page);
  await setField(page, 'Engineering head', openDepartmentDialog, 'head_employee_id', 'OK', head);
}

/**
 * Reads a user's roles in EK Demo Services from Platform > Tenants > EK Demo Services > "Users & Roles", a table
 * with no controls in its rows (probe 27 Nov 2026). Only links and the tab are clicked. Run as the superadmin, not
 * while impersonating. (The Platform > Users chip has no role tooltip, and a "Remove from" x sits inside it.)
 */
export async function readTenantRole(page: Page, user: TestUser): Promise<string> {
  assertSame('role user', user, ROLE_USER);
  await page.goto('/platform/tenants');
  const tenantRow = page.getByRole('row').filter({ hasText: ALLOWED_TENANT_SLUG });
  await expect(tenantRow).toHaveCount(1);
  await tenantRow.getByRole('link', { name: ALLOWED_TENANT, exact: true }).click();
  await page.getByRole('tab', { name: 'Users & Roles' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Users & Roles' });
  const row = panel.getByRole('row').filter({ hasText: user.email });
  await expect(row).toHaveCount(1);
  const headers = (await panel.getByRole('columnheader').allInnerTexts()).map((t) => t.trim());
  const col = headers.indexOf('Roles');
  if (col < 0) throw new Error(`No "Roles" column on Users & Roles, headers: ${headers.join(', ')}`);
  return (await row.getByRole('cell').nth(col).innerText()).trim();
}

/** Preflight for option (ii): Test's role is changed by hand on Platform; stop the run if it is wrong for this step. */
export async function requireTestRole(page: Page, want: 'hr_admin' | 'employee', step: string): Promise<void> {
  const got = await readTenantRole(page, ROLE_USER);
  if (got !== want) {
    throw new Error(
      `Preflight for ${step}: Test's role in ${ALLOWED_TENANT} is "${got}", this step needs "${want}". ` +
        `Change it by hand on Platform > Users, then rerun.`,
    );
  }
  console.log(`Preflight for ${step}: Test's role in ${ALLOWED_TENANT} is ${got}`);
}

/** Test's EK Demo Services membership: HR Admin (true) or Employee (false). Never zero roles, never another membership. */
export async function setHrAdminRole(page: Page, user: TestUser, hrAdmin: boolean, tenant = ALLOWED_TENANT): Promise<void> {
  assertSame('role user', user, ROLE_USER);
  assertAllowedTenant(tenant);
  void hrAdmin;
  await assertActiveTenant(page);
  throw new Error('setHrAdminRole: on hold, the role screen is Platform only (Add to Tenant); waiting for a decision');
}
