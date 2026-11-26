import { test as base, expect } from '@playwright/test';
import { Impersonation } from './pages/Impersonation';
import type { TestUser } from './support/testData';

type AsUser = (user: TestUser, title: string, fn: () => Promise<void>) => Promise<void>;

/**
 * asUser: impersonate one user, run the steps, always Exit before the next user.
 * On failure it attaches a screenshot of the failing page before Exit, and an
 * Exit failure never hides the step's own error.
 */
export const test = base.extend<{ asUser: AsUser }>({
  asUser: async ({ page }, use, testInfo) => {
    const impersonation = new Impersonation(page);
    await use((user, title, fn) =>
      base.step(`${user.name}: ${title}`, async () => {
        try {
          await impersonation.start(user.email);
          await fn();
        } catch (err) {
          await testInfo
            .attach(`failure-${user.name}`, { body: await page.screenshot(), contentType: 'image/png' })
            .catch(() => {});
          await impersonation.exit().catch((exitErr) => {
            console.log(`Exit failed after an error as ${user.name}, check the impersonation banner by hand: ${exitErr}`);
          });
          throw err;
        }
        await impersonation.exit();
      }),
    );
  },
});

export { expect };
