import { expect, type Page } from '@playwright/test';

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Platform > Users "Login as user", and the amber banner's Exit. Nothing else on that menu is ever clicked. */
export class Impersonation {
  constructor(private readonly page: Page) {}

  private get exitButton() {
    return this.page.getByRole('button', { name: 'Exit', exact: true });
  }

  async start(email: string) {
    await this.page.goto('/platform/users');
    await this.page.getByRole('textbox', { name: /search/i }).fill(email);
    const row = this.page.getByRole('row').filter({ hasText: email });
    await expect(row).toHaveCount(1);
    // The three-dot actions menu is the last button in the user's row.
    await row.getByRole('button').last().click();
    await this.page.getByRole('menuitem', { name: 'Login as user' }).click();
    const confirm = this.page
      .getByRole('alertdialog', { name: /login as user/i })
      .or(this.page.getByRole('dialog', { name: /login as user/i }));
    await confirm.getByRole('button', { name: 'Login as user' }).click();
    await expect(this.page).toHaveURL(/\/dashboard/);
    await expect(this.page.getByText(new RegExp(`Impersonating.*${escapeRegExp(email)}`))).toBeVisible();
  }

  async exit() {
    // Navigating away closes any open dialog without clicking anything in it.
    await this.page.goto('/dashboard');
    // The banner renders after load; no Exit within 10 s means no impersonation is active.
    await this.exitButton.waitFor({ timeout: 10_000 }).catch(() => {});
    if (await this.exitButton.isVisible()) await this.exitButton.click();
    // Exit lands on /platform or /auth/select-tenant; both are the superadmin's own session.
    await this.page.waitForURL((url) => /^\/(platform|auth\/select-tenant)/.test(url.pathname), { timeout: 30_000 });
    // Exit rotates the refresh token: save it, or the next browser context in this run starts with a revoked one.
    await this.page.context().storageState({ path: '.auth/superadmin.json' });
  }
}
