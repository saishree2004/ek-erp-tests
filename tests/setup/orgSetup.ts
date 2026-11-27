import { expect, type Page } from '@playwright/test';
import { USERS, type TestUser } from '../support/testData';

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

/** Approval Flow's current contract: Manager = Supervisor, or none. Reads first, changes only if different. */
export async function setContractManager(page: Page, employee: TestUser, manager: TestUser | null): Promise<void> {
  assertSame('contract employee', employee, CONTRACT_EMPLOYEE);
  if (manager !== null) assertSame('contract manager', manager, CONTRACT_MANAGER);
  await assertActiveTenant(page);
  throw new Error('setContractManager: selectors not confirmed yet (Edit Contract save button, contract row, clearing the Manager)');
}

/** Engineering's head of department: Head, or none. Reads first, changes only if different. */
export async function setDeptHead(page: Page, department: string, head: TestUser | null): Promise<void> {
  if (department !== DEPARTMENT) throw new ScopeError(`Out of scope: department "${department}" is not ${DEPARTMENT}`);
  if (head !== null) assertSame('department head', head, DEPARTMENT_HEAD);
  await assertActiveTenant(page);
  throw new Error('setDeptHead: selectors not confirmed yet (clearing the Head of department field)');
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
