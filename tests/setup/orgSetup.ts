import { expect, type Locator, type Page } from '@playwright/test';
import { USERS, type TestUser } from '../support/testData';
import { englishDates } from '../support/slots';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { closeSelectList, openSelectList } from '../support/antSelect';

/**
 * Org setup helpers for the leave flow. HARD SCOPE (see FLOW.md "Hard scope"):
 * - tenant EK Demo Services only; users Approval Flow, Supervisor, Test, Head, Owner only;
 * - contract: only Approval Flow's current contract, only its Manager field (Supervisor <-> none);
 * - department: only Engineering, only its head field (Head <-> none);
 * - role: only Test's EK Demo Services membership (HR Admin <-> Employee), never another membership, set on Platform
 *   as the superadmin (setTestRole, the only superadmin write).
 * Every helper checks the allowlist before it touches the page; tenant writes assert the active tenant first.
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
  // One retry: on 30 Nov the restore's pick left the field empty once, and the same pick worked on the next run.
  for (let attempt = 1; ; attempt++) {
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
    if (matches(shown, want)) return;
    const what = `Field shows ${JSON.stringify(shown)} after picking ${want ? want.name : 'none'}`;
    if (attempt >= 2) throw new Error(`${what} (2 tries); nothing saved`);
    console.log(`${what}; trying once more`);
  }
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

/** Test's membership row on Users & Roles: "Roles" (e.g. hr_admin) and "Type" (Employee / No employee record). */
export type Membership = { role: string; type: string };

/**
 * Reads a user's EK Demo Services membership from Platform > Tenants > EK Demo Services > "Users & Roles", a table
 * with no controls in its rows (probe 27 Nov 2026). Only links and the tab are clicked. Run as the superadmin, not
 * while impersonating. Returns null when the user has no row (no membership). The row is matched by the exact email.
 */
export async function readMembership(page: Page, user: TestUser): Promise<Membership | null> {
  assertSame('role user', user, ROLE_USER);
  await page.goto('/platform/tenants');
  const tenantRow = page.getByRole('row').filter({ hasText: ALLOWED_TENANT_SLUG });
  await expect(tenantRow).toHaveCount(1);
  await tenantRow.getByRole('link', { name: ALLOWED_TENANT, exact: true }).click();
  await page.getByRole('tab', { name: 'Users & Roles' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Users & Roles' });
  const dataRows = panel.getByRole('row').filter({ has: page.getByRole('cell') });
  // The tenant always has its Owner, so an empty table is still loading, not "Test missing".
  await expect(dataRows.first()).toBeVisible();
  const exact = dataRows.filter({ has: page.getByText(user.email, { exact: true }) });
  const loose = dataRows.filter({ hasText: user.email });
  const [ne, nl] = [await exact.count(), await loose.count()];
  if (ne === 0 && nl === 0) return null;
  if (ne !== 1) throw new Error(`Users & Roles: ${ne} rows show exactly ${user.email} (${nl} contain it), expected one`);
  const headers = (await panel.getByRole('columnheader').allInnerTexts()).map((t) => t.trim());
  const [roleCol, typeCol] = [headers.indexOf('Roles'), headers.indexOf('Type')];
  if (roleCol < 0 || typeCol < 0) throw new Error(`No "Roles" or "Type" column on Users & Roles, headers: ${headers.join(', ')}`);
  const cells = exact.getByRole('cell');
  return { role: (await cells.nth(roleCol).innerText()).trim(), type: (await cells.nth(typeCol).innerText()).trim() };
}

/** Test's role in EK Demo Services ("Roles" cell). Throws when Test has no membership there. */
export async function readTenantRole(page: Page, user: TestUser): Promise<string> {
  const m = await readMembership(page, user);
  if (!m) throw new Error(`${user.email} has no membership in ${ALLOWED_TENANT}. Run npm run test:leave:restore.`);
  return m.role;
}

/** Read-only preflight: stop the step if Test's role is wrong for it (setTestRole sets it; restore puts back hr_admin). */
export async function requireTestRole(page: Page, want: 'hr_admin' | 'employee', step: string): Promise<void> {
  const got = await readTenantRole(page, ROLE_USER);
  if (got !== want) {
    throw new Error(
      `Preflight for ${step}: Test's role in ${ALLOWED_TENANT} is "${got}", this step needs "${want}". ` +
        `Run npm run test:leave:restore, then rerun.`,
    );
  }
  console.log(`Preflight for ${step}: Test's role in ${ALLOWED_TENANT} is ${got}`);
}

export type TestRole = 'hr_admin' | 'employee';
/** The only roles setTestRole may pick, by exact option text in "Assign Test to Tenant". Never Owner, Admin or anything else. */
const ROLE_OPTIONS: Readonly<Record<TestRole, string>> = { hr_admin: 'HR Admin', employee: 'Employee' };
const PLATFORM_NAME = 'Test'; // Test's name on Platform > Users ("Assign Test to Tenant")
export const ROLE_BACKUP = '.auth/test-role-backup.json';
/**
 * Users & Roles "Type" -> the "Counts as staff" switch to re-add with. Only "Employee" (switch on) is known: Test was added
 * with the switch on (30 Nov 2026) and reads "Employee"; the switch defaults to on. Any other Type stops setTestRole.
 */
const STAFF_BY_TYPE: Readonly<Record<string, boolean>> = { Employee: true };

function assertTestRole(role: string): asserts role is TestRole {
  if (!Object.hasOwn(ROLE_OPTIONS, role)) throw new ScopeError(`Out of scope: role "${role}" is not hr_admin or employee`);
}

type RoleBackup = { email: string; tenant: string; role: TestRole; type: string; savedAt: string };

function staffFor(type: string): boolean {
  if (!Object.hasOwn(STAFF_BY_TYPE, type)) throw new Error(`Test's Type is "${type}", only "Employee" is known; nothing changed`);
  return STAFF_BY_TYPE[type];
}

function readBackup(): RoleBackup {
  if (!existsSync(ROLE_BACKUP)) throw new Error(`Test has no ${ALLOWED_TENANT} membership and ${ROLE_BACKUP} is missing. Add Test by hand on Platform.`);
  const b = JSON.parse(readFileSync(ROLE_BACKUP, 'utf8')) as RoleBackup;
  if (b.email !== ROLE_USER.email || b.tenant !== ALLOWED_TENANT) throw new ScopeError(`Out of scope: ${ROLE_BACKUP} is for ${b.email} in ${b.tenant}`);
  assertTestRole(b.role);
  return b;
}

/** Platform > Users, Test's row matched by the exact email. Fails unless this is the superadmin's own session. */
async function platformUserRow(page: Page): Promise<Locator> {
  await page.goto('/platform/users');
  await expect(page, 'Platform > Users needs the superadmin session').toHaveURL(/\/platform\/users/);
  await expect(page.getByRole('button', { name: 'Exit', exact: true }), 'superadmin writes are never made while impersonating').toHaveCount(0);
  await page.getByRole('textbox', { name: /search/i }).fill(ROLE_USER.email);
  const row = page.getByRole('row').filter({ has: page.getByText(ROLE_USER.email, { exact: true }) });
  await expect(row, `one Platform > Users row for ${ROLE_USER.email}`).toHaveCount(1);
  return row;
}

/** The only confirm setTestRole may click in (probe 30 Nov 2026), compared as whole text including its buttons. */
const REMOVE_CONFIRM_TEXT =
  `Remove ${ROLE_USER.email} from ${ALLOWED_TENANT}? Their roles there are removed and their user there is set inactive. ` +
  `A platform admin can still open the tenant. Cancel Remove`;

/**
 * Clicks the x on Test's EK Demo Services chip, found by its label in Test's row, then "Remove" in the confirm only when
 * the confirm's text is exactly REMOVE_CONFIRM_TEXT. Any other dialog: screenshot, print, click nothing, throw.
 */
async function removeMembership(page: Page): Promise<void> {
  const row = await platformUserRow(page);
  const remove = row.getByRole('button', { name: `Remove from ${ALLOWED_TENANT}`, exact: true });
  await expect(remove, `one "Remove from ${ALLOWED_TENANT}" in Test's row`).toHaveCount(1);
  await remove.click();
  const confirm = page.locator('.ant-popover:visible, .ant-modal-wrap:visible, [role="alertdialog"]:visible');
  await expect(confirm.first()).toBeVisible();
  const n = await confirm.count();
  const text = clean(await confirm.first().innerText());
  if (n !== 1 || text !== REMOVE_CONFIRM_TEXT) {
    await page.screenshot({ path: 'test-results/unknown-remove-confirm.png' });
    throw new Error(`Unknown dialog after "Remove from ${ALLOWED_TENANT}" (${n} open), nothing clicked: ${text}`);
  }
  const ok = confirm.getByRole('button', { name: 'Remove', exact: true });
  await expect(ok, 'one "Remove" button in the confirm').toHaveCount(1);
  await ok.click();
  await expect(page.getByText(`Removed from ${ALLOWED_TENANT}`, { exact: true })).toBeVisible();
  await expect(remove).toHaveCount(0);
}

/** "Add to Tenant" for Test: EK Demo Services, the exact role option, "Counts as staff" = staff, OK. */
async function addMembership(page: Page, role: TestRole, staff: boolean): Promise<void> {
  const row = await platformUserRow(page);
  await row.getByRole('button').last().click(); // the three-dot menu is the last button in the row
  // The icon adds its own word to the accessible name, so match the text. Sidebar links are menuitems too; none reads this.
  const add = page.getByRole('menuitem').filter({ hasText: /^\s*Add to Tenant\s*$/ });
  await expect(add, 'one "Add to Tenant" menu item').toHaveCount(1);
  await add.click();
  const dialog = page.getByRole('dialog').filter({ hasText: `Assign ${PLATFORM_NAME} to Tenant` });
  await expect(dialog).toBeVisible();
  try {
    await pickExact(page, selectById(dialog, 'tenant_id'), 'tenant_id', ALLOWED_TENANT);
    const label = ROLE_OPTIONS[role];
    await pickExact(page, selectById(dialog, 'role_name'), 'role_name', label);
    const shownRole = await readSelect(selectById(dialog, 'role_name'));
    if (shownRole !== label || /^(owner|admin)$/i.test(shownRole)) throw new ScopeError(`Role shows ${JSON.stringify(shownRole)}, wanted "${label}"; not saved`);
    const shownTenant = await readSelect(selectById(dialog, 'tenant_id'));
    if (shownTenant !== ALLOWED_TENANT) throw new ScopeError(`Tenant shows ${JSON.stringify(shownTenant)}; not saved`);
    const sw = dialog.locator('#is_employee');
    if ((await sw.getAttribute('aria-checked')) !== String(staff)) await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', String(staff));
    await dialog.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(dialog).toBeHidden();
  } catch (err) {
    await page.goto('/platform/users'); // closes the dialog without clicking in it
    throw err;
  }
}

/** Opens the select, types `text`, clicks the one option whose text is exactly `text`, and checks the field shows it. */
async function pickExact(page: Page, select: Locator, id: string, text: string): Promise<void> {
  await select.locator(`input#${id}`).click();
  const input = select.locator(`input#${id}`);
  if (await input.isEditable()) await input.fill(text); // Tenant is searchable, Role is a plain list (readonly input)
  const options = openSelectList(page).locator('.ant-select-item-option').filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  await expect(options, `exactly one "${text}" option`).toHaveCount(1);
  await options.click();
  await closeSelectList(page, text);
  const shown = await readSelect(select);
  if (shown !== text) throw new Error(`Field shows ${JSON.stringify(shown)} after picking "${text}"; not saved`);
}

/**
 * Sets Test's role in EK Demo Services on Platform, as the superadmin. Platform has no role edit: the membership is
 * removed (chip x) and added again (Add to Tenant). The only superadmin write in the suite.
 * - before removing, Test's role and Type go to ROLE_BACKUP; the re-add uses that Type's "Counts as staff";
 * - when Test has no membership (a run killed between remove and add), it adds from ROLE_BACKUP's Type;
 * - reads back from Users & Roles; retries the add up to 3 times while Test is missing; a wrong role read back stops it.
 * FORCE_FAIL=after-remove stops right after the remove, to prove npm run test:leave:restore re-adds Test.
 */
export async function setTestRole(page: Page, user: TestUser, role: TestRole, tenant = ALLOWED_TENANT): Promise<void> {
  assertSame('role user', user, ROLE_USER);
  assertAllowedTenant(tenant);
  assertTestRole(role);
  const before = await readMembership(page, user);
  if (before?.role === role) {
    console.log(`Test role: already ${role}, no change`);
    return;
  }
  let type: string;
  if (before) {
    assertTestRole(before.role); // one known role only; never touch a membership holding anything else
    staffFor(before.type);
    const backup: RoleBackup = { email: user.email, tenant, role: before.role, type: before.type, savedAt: new Date().toISOString() };
    writeFileSync(ROLE_BACKUP, JSON.stringify(backup, null, 2));
    type = before.type;
    await removeMembership(page);
    if (process.env.FORCE_FAIL === 'after-remove') throw new Error('Forced failure right after the remove (FORCE_FAIL=after-remove)');
  } else {
    type = readBackup().type;
    console.log(`Test role: no ${tenant} membership, re-adding from ${ROLE_BACKUP} (Type ${type})`);
  }
  const staff = staffFor(type);
  for (let attempt = 1; ; attempt++) {
    await addMembership(page, role, staff).catch((err) => console.log(`Test role: add attempt ${attempt} failed: ${err}`));
    const after = await readMembership(page, user);
    if (after) {
      if (after.role !== role || after.type !== type) throw new Error(`Test role: wanted ${role} / ${type}, reads back ${after.role} / ${after.type}`);
      console.log(`Test role: ${before?.role ?? 'none'} -> ${after.role} (Type ${after.type})`);
      return;
    }
    if (attempt === 3) throw new Error(`Test is still missing from ${tenant} after 3 adds. Run npm run test:leave:restore or add Test by hand.`);
    console.log(`Test role: Test missing after add attempt ${attempt}, retrying`);
  }
}
