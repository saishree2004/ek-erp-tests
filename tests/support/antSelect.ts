import { expect, type Page } from '@playwright/test';

/** Every Ant Design Select list that is open right now (lists render in a portal at the end of <body>). */
export const openSelectList = (page: Page) => page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');

/**
 * After a pick: waits for the list to close, presses Escape once if it is still open, then insists it is gone,
 * so an open list never covers the next field. Escape only fires while a list is open, so it does not reach the dialog.
 */
export async function closeSelectList(page: Page, label: string): Promise<void> {
  const open = openSelectList(page);
  await expect(open).toHaveCount(0, { timeout: 2_000 }).catch(async () => {
    if ((await open.count()) > 0) await page.keyboard.press('Escape');
  });
  await expect(open, `dropdown list still open after choosing "${label}", even after Escape`).toHaveCount(0);
}
