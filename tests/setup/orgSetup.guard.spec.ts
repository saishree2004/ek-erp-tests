import { test, expect, type Page } from '@playwright/test';
import { USERS, type TestUser } from '../support/testData';
import { ScopeError, readMembership, readTenantRole, setContractManager, setDeptHead, setTestRole, type TestRole } from './orgSetup';

// Unit check, no browser: every helper must reject an out-of-scope target before it touches the page.
// The fake page throws on any use, so a helper that reached the page fails with a different error.
const untouchablePage = new Proxy({} as Page, {
  get: (_t, prop) => {
    if (prop === 'then') return undefined; // not a thenable
    throw new Error(`page.${String(prop)} used before the scope check`);
  },
});
const outsider = { name: 'Testing Nepal', email: 'outsider@example.invalid' } as unknown as TestUser;

const cases: [string, () => Promise<void>][] = [
  ['setContractManager: employee not on the list', () => setContractManager(untouchablePage, outsider, null)],
  ['setContractManager: manager not on the list', () => setContractManager(untouchablePage, USERS.employee, outsider)],
  ['setContractManager: allowed user, wrong contract', () => setContractManager(untouchablePage, USERS.head, null)],
  ['setContractManager: allowed user, wrong manager', () => setContractManager(untouchablePage, USERS.employee, USERS.owner)],
  ['setDeptHead: head not on the list', () => setDeptHead(untouchablePage, 'Engineering', outsider)],
  ['setDeptHead: other department', () => setDeptHead(untouchablePage, 'Sales', null)],
  ['setDeptHead: allowed user, wrong head', () => setDeptHead(untouchablePage, 'Engineering', USERS.supervisor)],
  ['setTestRole: user not on the list', () => setTestRole(untouchablePage, outsider, 'employee')],
  ['setTestRole: allowed user, not Test', () => setTestRole(untouchablePage, USERS.employee, 'employee')],
  ['setTestRole: Owner role', () => setTestRole(untouchablePage, USERS.hrAdmin, 'owner' as TestRole)],
  ['setTestRole: Admin role', () => setTestRole(untouchablePage, USERS.hrAdmin, 'admin' as TestRole)],
  ['setTestRole: Owner option label', () => setTestRole(untouchablePage, USERS.hrAdmin, 'Owner' as TestRole)],
  ['setTestRole: inherited key', () => setTestRole(untouchablePage, USERS.hrAdmin, 'toString' as TestRole)],
  ['readTenantRole: user not on the list', () => readTenantRole(untouchablePage, outsider).then(() => {})],
  ['readTenantRole: allowed user, not Test', () => readTenantRole(untouchablePage, USERS.owner).then(() => {})],
  ['setTestRole: other tenant', () => setTestRole(untouchablePage, USERS.hrAdmin, 'employee', 'EK Demo Trading')],
  ['readMembership: allowed user, not Test', () => readMembership(untouchablePage, USERS.owner).then(() => {})],
];

for (const [name, call] of cases) {
  test(`scope guard: ${name}`, async () => {
    await expect(call()).rejects.toThrow(ScopeError);
  });
}
