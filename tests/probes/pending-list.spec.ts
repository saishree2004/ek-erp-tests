import { test } from '../fixtures';
import { LeavePage } from '../pages/LeavePage';
import { USERS } from '../support/testData';

// Read only: prints Approval Flow's Pending requests on My Requests and the Annual leave balance. Clicks nothing but page links.
// Run by path only: npx playwright test tests/probes/pending-list.spec.ts --project=chromium
test('Probe: list Approval Flow Pending requests and balance', async ({ page, asUser }) => {
  const leave = new LeavePage(page);
  await asUser(USERS.employee, 'reads My Requests', async () => {
    await leave.goto();
    console.log(`Annual leave balance: ${await leave.annualBalance()} days`);
    const rows = page.getByRole('row');
    await rows.nth(1).waitFor();
    const pages: string[] = [];
    for (let p = 1; ; p++) {
      const texts = (await rows.allInnerTexts()).slice(1).map((t) => t.replace(/\s+/g, ' ').trim());
      pages.push(`page ${p}: ${texts.length} rows`);
      texts.filter((t) => /\bPending\b/.test(t)).forEach((t) => console.log(`Pending: ${t}`));
      const next = page.locator('.ant-pagination-next:not(.ant-pagination-disabled)');
      if ((await next.count()) === 0) break;
      const first = texts[0];
      await next.click();
      await page.waitForFunction((prev) => {
        const r = document.querySelectorAll('tbody tr');
        return r.length > 0 && (r[0] as HTMLElement).innerText.replace(/\s+/g, ' ').trim() !== prev;
      }, first);
    }
    console.log(`Scanned ${pages.join(', ')}`);
  });
});
