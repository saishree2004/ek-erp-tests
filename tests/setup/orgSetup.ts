import type { Page } from '@playwright/test';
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

/** Test's EK Demo Services membership: HR Admin (true) or Employee (false). Never zero roles, never another membership. */
export async function setHrAdminRole(page: Page, user: TestUser, hrAdmin: boolean, tenant = ALLOWED_TENANT): Promise<void> {
  assertSame('role user', user, ROLE_USER);
  assertAllowedTenant(tenant);
  void hrAdmin;
  await assertActiveTenant(page);
  throw new Error('setHrAdminRole: on hold, the role screen is Platform only (Add to Tenant); waiting for a decision');
}
