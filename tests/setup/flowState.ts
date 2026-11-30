import type { Browser, Page } from '@playwright/test';
import { Impersonation } from '../pages/Impersonation';
import { USERS } from '../support/testData';
import { readContractManager, readDeptHead, readTenantRole, setContractManager, setDeptHead, setTestRole, type TestRole } from './orgSetup';

/** Org state per step of the leave flow: does Approval Flow's contract have a manager, does Engineering have a head. */
export type OrgState = { manager: boolean; head: boolean };
export const BASELINE: OrgState = { manager: true, head: true }; // A, B
export const NO_MANAGER: OrgState = { manager: false, head: true }; // C, D1
export const NO_MANAGER_NO_HEAD: OrgState = { manager: false, head: false }; // D2, E

/** A fresh superadmin page for beforeAll hooks, which get no page fixture. */
export async function superadminPage(browser: Browser): Promise<Page> {
  return browser.newPage({ baseURL: process.env.BASE_URL, storageState: '.auth/superadmin.json', viewport: { width: 1280, height: 720 } });
}

/** As Owner: sets the manager and the head to `state` (each read first, changed only if different), then Exits. */
export async function applyOrgState(page: Page, state: OrgState): Promise<void> {
  const impersonation = new Impersonation(page);
  await impersonation.start(USERS.owner.email);
  try {
    await setContractManager(page, USERS.employee, state.manager ? USERS.supervisor : null);
    await setDeptHead(page, 'Engineering', state.head ? USERS.head : null);
  } finally {
    await impersonation.exit();
  }
}

/** For a spec's beforeAll: opens its own page, applies the state, closes the page. */
export async function applyOrgStateIn(browser: Browser, state: OrgState): Promise<void> {
  const page = await superadminPage(browser);
  try {
    await applyOrgState(page, state);
  } finally {
    await page.close();
  }
}

/** For a beforeAll/afterAll: sets Test's role on Platform as the superadmin (see setTestRole), on its own page. */
export async function setTestRoleIn(browser: Browser, role: TestRole): Promise<void> {
  const page = await superadminPage(browser);
  try {
    await setTestRole(page, USERS.hrAdmin, role);
  } finally {
    await page.close();
  }
}

/** Prints the three settings: manager, head (read as Owner) and Test's role (read on Platform). */
export async function printSettings(page: Page, label: string): Promise<void> {
  const impersonation = new Impersonation(page);
  await impersonation.start(USERS.owner.email);
  let manager: string | null, head: string | null;
  try {
    manager = await readContractManager(page);
    head = await readDeptHead(page);
  } finally {
    await impersonation.exit();
  }
  const role = await readTenantRole(page, USERS.hrAdmin);
  console.log(`${label}: Manager = ${manager ?? 'none'}, Engineering head = ${head ?? 'none'}, Test role = ${role}`);
}

/** FORCE_FAIL=<step> makes that step fail on purpose after its setup, before any request, to prove the restore. */
export function forcedFailure(step: string): void {
  if (process.env.FORCE_FAIL === step) throw new Error(`Forced failure in ${step} (FORCE_FAIL=${step})`);
}
