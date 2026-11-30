import { expect, type Page } from '@playwright/test';

/** One notification as "Title | text" (the relative time is left out, it changes between reads). */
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
      'an older notification was deleted or changed. Check /notifications by hand.',
  );
}

const LEAVE = /leave/i;

/**
 * The full notifications list (/notifications, opened from the bell's "View all notifications"), every page.
 * The bell panel holds only the latest 10 (probe 30 Nov 2026), so a baseline read there could overflow; this list cannot.
 * Read only: never clicks "Mark all read", "Mark read", "Delete" or an item. Returns to the page it started on.
 */
export class NotificationsPanel {
  constructor(private readonly page: Page) {}

  /** "Title | text" for each item on the current list page, read in one DOM pass so a re-render cannot split it. */
  private async pageItems(): Promise<Notification[]> {
    const items = await this.page.locator('.ant-list-item').evaluateAll((els) =>
      els.map((el) => {
        const title = el.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]')?.textContent?.trim() ?? '';
        const lines = (el as HTMLElement).innerText.split('\n').map((t) => t.trim()).filter(Boolean);
        return title ? `${title} | ${lines[lines.indexOf(title) + 1] ?? ''}` : '';
      }),
    );
    if (items.includes('')) throw new Error('A notification without a title heading: the list layout changed. Check /notifications by hand.');
    return items;
  }

  /** Reads every item on every page, newest first, and checks the count against "N total notifications". */
  async read(): Promise<Notification[]> {
    const back = this.page.url();
    await this.page.goto('/notifications');
    // Positive anchor: the total line with no spinner, on 3 polls in a row. While loading the page shows "0 total notifications"
    // under a spinner (probe 30 Nov 2026), so the line alone proves nothing. A timeout fails; it never reads as "no notifications".
    const totalLine = this.page.getByText(/^\d+ total notifications?$/);
    const spinner = this.page.locator('.ant-spin-spinning');
    let streak = 0;
    await expect
      .poll(async () => (streak = (await totalLine.isVisible()) && (await spinner.count()) === 0 ? streak + 1 : 0), {
        message: 'Notifications page loaded ("N total notifications", no spinner)',
        intervals: [500],
        timeout: 20_000,
      })
      .toBeGreaterThanOrEqual(3);
    const total = Number((await totalLine.innerText()).match(/\d+/)![0]);
    const all: Notification[] = [];
    if (total > 0) {
      await expect(this.page.locator('.ant-list-item').first(), 'first notification rendered').toBeVisible();
      const active = this.page.locator('.ant-pagination-item-active');
      for (;;) {
        const texts = await this.pageItems();
        all.push(...texts);
        const next = this.page.locator('.ant-pagination-next:not(.ant-pagination-disabled)');
        if ((await next.count()) === 0) break;
        const n = Number(await active.getAttribute('title'));
        await next.click();
        await expect(active).toHaveAttribute('title', String(n + 1));
        await expect.poll(async () => (await this.pageItems()).join('\n'), { message: `notifications page ${n + 1} loaded` }).not.toBe(texts.join('\n'));
      }
    }
    expect(all.length, `read every notification (page says ${total} total)`).toBe(total);
    if (back.startsWith('http')) await this.page.goto(back);
    return all;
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

  /** A new item with this exact title (and the date, when given) must arrive within 20 s. Returns the new items. */
  async expectNew(who: string, before: readonly Notification[], title: string, ymd?: string): Promise<Notification[]> {
    const match = (t: Notification) => t.split(' | ')[0] === title && (!ymd || t.includes(ymd));
    let items: Notification[] = [];
    await expect
      .poll(async () => (items = await this.newItems(before)).some(match), {
        message: `${who}: a new "${title}"${ymd ? ` for ${ymd}` : ''} notification`,
        intervals: [2_000],
        timeout: 20_000,
      })
      .toBe(true)
      .finally(() => NotificationsPanel.print(who, items));
    return items;
  }

  /** New leave items after 3 reads, 1.5 s apart (absence needs a wait, FLOW.md > Test rules); stops early on the first one. */
  async watchNew(who: string, before: readonly Notification[]): Promise<Notification[]> {
    let items: Notification[] = [];
    for (let i = 0; i < 3; i++) {
      if (i) await this.page.waitForTimeout(1_500);
      items = await this.newItems(before);
      if (items.some((t) => LEAVE.test(t))) break;
    }
    NotificationsPanel.print(who, items);
    return items.filter((t) => LEAVE.test(t));
  }

  /** No new leave notification (watchNew). Returns the new items. */
  async expectNoNew(who: string, before: readonly Notification[]): Promise<Notification[]> {
    const items = await this.watchNew(who, before);
    expect(items, `${who}: new leave notifications`).toEqual([]);
    return items;
  }
}
