import { expect, type Page } from '@playwright/test';

/** The bell's panel. Read only: no badge counts, and "Mark all read" is never clicked. */
export class NotificationsPanel {
  constructor(private readonly page: Page) {}

  private get panel() {
    // antd Dropdown overlay with no ARIA roles; the open one holds the bold "Notifications" header.
    return this.page
      .locator('.ant-dropdown:not(.ant-dropdown-hidden)')
      .filter({ has: this.page.getByText('Notifications', { exact: true }) })
      .first();
  }

  /** Opens the panel, prints the first `n` items (title and text), closes it, returns their texts. Asserts nothing about the items. */
  async printFirst(n: number, who: string): Promise<string[]> {
    await this.page.getByRole('button', { name: 'bell', exact: true }).click();
    await expect(this.panel).toBeVisible();
    const items = this.panel
      .locator('div.cursor-pointer')
      .filter({ hasNotText: /mark all read|view all/i });
    await items.first().waitFor({ timeout: 5_000 }).catch(() => {});

    const texts = (await items.allInnerTexts()).slice(0, n);
    if (texts.length === 0) {
      console.log(`${who}: 0 notification items found`);
    } else {
      console.log(`${who}: first ${texts.length} notifications:`);
      texts.forEach((t, i) => console.log(`  ${i + 1}. ${t.split('\n').map((s) => s.trim()).filter(Boolean).join(' | ')}`));
    }
    await this.page.keyboard.press('Escape');
    return texts;
  }
}
