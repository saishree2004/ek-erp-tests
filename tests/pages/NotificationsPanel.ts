import { expect, type Page } from '@playwright/test';

/** One notification as "Title | text", without the relative time ("a few seconds ago"), which changes between reads. */
export type Notification = string;

/**
 * The items above the baseline: the smallest offset k at which `now[k..]` lines up with `before`.
 * Notifications carry only the leave date and dates get reused across runs, so "newer than before the submit" is the only safe signal.
 * shortcut: a baseline whose top items are all identical can line up too early (new identical items read as old); fine while
 * the lists mix titles and dates, revisit if a check ever reads 0 new when it should not.
 */
export function newSince(before: readonly Notification[], now: readonly Notification[]): Notification[] {
  if (before.length === 0) return [...now];
  for (let k = 0; k < now.length; k++) {
    const overlap = Math.min(before.length, now.length - k);
    if (before.slice(0, overlap).every((t, i) => t === now[k + i])) return now.slice(0, k);
  }
  throw new Error(
    `Cannot line up the notifications with the baseline (${now.length} now, ${before.length} before): ` +
      'more new items than the panel shows, or the list changed. Check the bell by hand.',
  );
}

const TIME = /^(a few seconds|a minute|an hour|a day|a month|a year|\d+ \w+) ago$|^just now$/i;
const LEAVE = /leave/i;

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

  /** Opens the panel, reads every item, closes it. */
  async read(): Promise<Notification[]> {
    await this.page.getByRole('button', { name: 'bell', exact: true }).click();
    await expect(this.panel).toBeVisible();
    const items = this.panel.locator('div.cursor-pointer').filter({ hasNotText: /mark all read|view all/i });
    await items.first().waitFor({ timeout: 5_000 }).catch(() => {});
    const texts = (await items.allInnerTexts()).map((t) =>
      t.split('\n').map((s) => s.trim()).filter((s) => s && !TIME.test(s)).join(' | '),
    );
    await this.page.keyboard.press('Escape');
    await expect(this.panel).toBeHidden();
    return texts;
  }

  /** The baseline, taken before the submit. */
  async snapshot(who: string): Promise<Notification[]> {
    const items = await this.read();
    console.log(`${who}: notification baseline: ${items.length} item(s)`);
    return items;
  }

  /** Items newer than the baseline. */
  async newItems(before: readonly Notification[]): Promise<Notification[]> {
    return newSince(before, await this.read());
  }

  private static print(who: string, items: readonly Notification[]): void {
    console.log(`${who}: ${items.length} new notification(s)${items.map((t, i) => `\n  ${i + 1}. ${t}`).join('')}`);
  }

  /** A new item with this exact title (and the date, when given) must arrive within 15 s. Returns the new items. */
  async expectNew(who: string, before: readonly Notification[], title: string, ymd?: string): Promise<Notification[]> {
    const match = (t: Notification) => t.split(' | ')[0] === title && (!ymd || t.includes(ymd));
    let items: Notification[] = [];
    await expect
      .poll(async () => (items = await this.newItems(before)).some(match), {
        message: `${who}: a new "${title}"${ymd ? ` for ${ymd}` : ''} notification`,
        intervals: [2_000],
        timeout: 15_000,
      })
      .toBe(true)
      .finally(() => NotificationsPanel.print(who, items));
    return items;
  }

  /** No new leave notification on 3 reads, 1.5 s apart (absence needs a wait, FLOW.md > Test rules). Returns the new items. */
  async expectNoNew(who: string, before: readonly Notification[]): Promise<Notification[]> {
    let items: Notification[] = [];
    for (let i = 0; i < 3; i++) {
      if (i) await this.page.waitForTimeout(1_500);
      items = await this.newItems(before);
      if (items.some((t) => LEAVE.test(t))) break;
    }
    NotificationsPanel.print(who, items);
    expect(items.filter((t) => LEAVE.test(t)), `${who}: new leave notifications`).toEqual([]);
    return items;
  }
}
