import { chromium } from '@playwright/test';

/**
 * Global setup: logs in as the platform superadmin once and saves the session.
 * Runs outside the test runner on purpose. Test steps would show filled values
 * in the report ("Fill <value>"), so MGR_USER and MGR_PASS must never be typed
 * inside a test. No trace, screenshot or video is recorded here.
 */
export default async function globalSetup() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL: process.env.BASE_URL });
    await page.goto('/auth/login');
    // Path only, so a query string like ?next=/platform can never satisfy a check.
    await page.waitForURL((url) => /\/auth\/login/.test(url.pathname));

    const email = page.getByPlaceholder('name@company.com');
    const password = page.getByPlaceholder('Enter your password');
    const emailTab = page.getByRole('tab', { name: 'Email & Password', exact: true });

    // The tab may not exist. Wait for whichever shows first, then select the tab only if it is not selected.
    await emailTab.or(email).first().waitFor();
    if ((await emailTab.count()) > 0 && (await emailTab.getAttribute('aria-selected')) !== 'true') {
      await emailTab.click();
    }

    await email.waitFor();
    await email.fill(process.env.MGR_USER!);
    await password.fill(process.env.MGR_PASS!);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL((url) => /\/platform/.test(url.pathname), { timeout: 30_000 });
    await page.context().storageState({ path: '.auth/superadmin.json' });
  } finally {
    await browser.close();
  }
}
