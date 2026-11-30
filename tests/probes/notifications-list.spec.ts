import { test, expect } from '../fixtures';
import { USERS } from '../support/testData';

// Read only: how many items the bell panel holds, whether it scrolls, and what "View all notifications" opens.
// Clicks the bell and "View all notifications" only. Never clicks "Mark all read" or an item.
// Run by path only: npx playwright test tests/probes/notifications-list.spec.ts --project=chromium
test('Probe: bell panel size and the full notifications list', async ({ page, asUser }) => {
  await asUser(USERS.owner, 'reads the bell and the full list', async () => {
    await page.goto('/leave');
    await page.getByRole('button', { name: 'bell', exact: true }).click();
    const panel = page.locator('.ant-dropdown:not(.ant-dropdown-hidden)').filter({ has: page.getByText('Notifications', { exact: true }) }).first();
    await expect(panel).toBeVisible();
    await page.waitForTimeout(2_000);
    const items = panel.locator('div.cursor-pointer').filter({ hasNotText: /mark all read|view all/i });
    console.log(`Panel items: ${await items.count()}`);
    const scrollers = await panel.evaluate((el) =>
      [el, ...el.querySelectorAll('*')]
        .filter((e) => e.scrollHeight > e.clientHeight + 2 && getComputedStyle(e).overflowY !== 'visible')
        .map((e) => `${e.tagName}.${String(e.className).slice(0, 60)} scroll ${e.scrollHeight}/${e.clientHeight}`),
    );
    console.log(`Scrollable in panel: ${scrollers.join(' || ') || '(none)'}`);
    const link = panel.getByText(/view all notifications/i).first();
    const href = await link.evaluate((el) => el.closest('a')?.getAttribute('href') ?? null);
    console.log(`View all: tag ${await link.evaluate((el) => el.tagName)}, href ${href}`);
    if (href) {
      await page.keyboard.press('Escape');
      await page.goto(href);
    } else {
      await link.click(); // a span with a click handler, not a link
    }
    await page.waitForTimeout(4_000);
    console.log(`Full list URL: ${page.url()}`);
    console.log(`Headings: ${(await page.getByRole('heading').allInnerTexts()).join(' | ')}`);
    console.log(`Buttons: ${(await page.getByRole('button').allInnerTexts()).map((t) => t.trim()).filter(Boolean).slice(0, 30).join(' | ')}`);
    console.log(`Pagination: ${await page.locator('.ant-pagination').count()}, list items: ${await page.locator('.ant-list-item').count()}, rows: ${await page.getByRole('row').count()}`);
    const text = (await page.locator('main').first().innerText().catch(() => page.locator('body').innerText())).slice(0, 1500);
    console.log(`Main text (first 1500 chars):\n${text}`);
    await page.screenshot({ path: 'test-results/probe-notifications-list.png', fullPage: true });
  });
});

// Read only: the full-list reader and the absence anchor on real pages. Searches a reason no request has.
test('Probe: notifications reader and the must-not-see anchor', async ({ page, asUser }) => {
  const { NotificationsPanel } = await import('../pages/NotificationsPanel');
  const { LeavePage } = await import('../pages/LeavePage');
  const notifications = new NotificationsPanel(page);
  const leave = new LeavePage(page);
  for (const user of [USERS.owner, USERS.supervisor]) {
    await asUser(user, 'reads all notifications and checks a missing reason', async () => {
      await leave.goto();
      const items = await notifications.read();
      console.log(`${user.name}: ${items.length} notifications, back on ${page.url()}; first: ${items[0]}; last: ${items.at(-1)}`);
      console.log(`${user.name}: columns: ${(await page.getByRole('columnheader').allInnerTexts()).join(' | ')}`);
      await leave.expectCannotSee('AT-000000000000', user.name, 'Team Requests');
    });
  }
});
