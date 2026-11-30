import { expect, test, type Locator, type Page } from '@playwright/test';
import { TEST_REASON, type LeaveDate } from '../support/testData';
import { closeSelectList, openSelectList } from '../support/antSelect';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Pick from an Ant Design Select: open it, click the option text in the open list (its role=option copies are hidden),
 * and check the field shows it. A click that lands while the page behind is still re-rendering can be dropped
 * (Scenario C, 27 Nov: list stayed open, field still empty), so the click is retried up to 3 times. Then the list must close.
 */
export async function choose(page: Page, box: Locator, label: string): Promise<number> {
  const open = openSelectList(page);
  // The .ant-select wrapper shows the picked value; the list itself is in a portal, outside it.
  const field = box.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " ant-select ")][1]');
  for (let attempt = 1; ; attempt++) {
    if ((await open.count()) === 0) await box.click();
    await open.getByText(label, { exact: true }).click();
    const picked = await expect(field).toContainText(label, { timeout: 3_000 }).then(() => true, () => false);
    if (picked) {
      await closeSelectList(page, label);
      return attempt - 1; // retries needed
    }
    if (attempt === 3) throw new Error(`Field still does not show "${label}" after 3 clicks on the option`);
    console.log(`Dropdown: click on "${label}" did not register, retrying (${attempt} of 3)`);
  }
}

/** /leave ("Leave Management"). Rows are only ever found by their exact reason text. */
export class LeavePage {
  constructor(private readonly page: Page) {}

  async goto(url = '/leave') {
    await this.page.goto(url);
    await expect(this.page.getByRole('heading', { name: 'Leave Management' })).toBeVisible();
  }

  async gotoTeamRequests() {
    await this.goto('/leave?tab=team');
  }

  /** Clicks the tab until it is selected: a click that lands while the tabs are still rendering is ignored (Scenario C, 27 Nov 2026). */
  async tab(name: string) {
    const tab = this.page.getByRole('tab', { name });
    await expect(async () => {
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
  }

  /** Every row on My Requests (all table pages), whitespace collapsed. Read only: clicks only the pager. */
  async allRows(): Promise<string[]> {
    const rows = this.page.getByRole('row');
    const active = this.page.locator('.ant-pagination-item-active');
    // While a page loads the table shows a "No data" placeholder row. Reading it then dropped every older page (27 Nov 2026),
    // so each page waits for real rows. shortcut: Approval Flow always has requests, so "No data" is never a valid answer here.
    const dataRows = async () => (await rows.allInnerTexts()).slice(1).map((t) => t.replace(/\s+/g, ' ').trim());
    const loaded = (t: string[], prevFirst?: string) => t.length > 0 && !t.includes('No data') && t[0] !== prevFirst;
    await expect.poll(async () => loaded(await dataRows()), { message: 'My Requests never showed rows' }).toBe(true);
    const all: string[] = [];
    for (;;) {
      const texts = await dataRows();
      all.push(...texts);
      const next = this.page.locator('.ant-pagination-next:not(.ant-pagination-disabled)');
      if ((await next.count()) === 0) return all;
      const page = Number(await active.getAttribute('title'));
      await next.click();
      await expect(active).toHaveAttribute('title', String(page + 1));
      await expect.poll(async () => loaded(await dataRows(), texts[0]), { message: `My Requests page ${page + 1} never loaded` }).toBe(true);
    }
  }

  /** Every row on My Requests whose text says Pending. Read only. */
  async pendingRows(): Promise<string[]> {
    return (await this.allRows()).filter((t) => /\bPending\b/.test(t));
  }

  /** The big "N days left" figure on the card whose badge is exactly "Annual leave". */
  async annualBalance(): Promise<number> {
    // shortcut: the card has no role. Innermost div with the exact badge and "days left" that holds no other card.
    const card = this.page
      .locator('div')
      .filter({ has: this.page.getByText('Annual leave', { exact: true }) })
      .filter({ hasText: 'days left' })
      .filter({ hasNotText: /Sick Leave|Unpaid leave/ })
      .last();
    await expect(card).toBeVisible();
    const text = await card.innerText();
    const match = text.match(/(\d+(?:\.\d+)?)\s*days left/);
    if (!match) throw new Error(`Could not read the Annual leave balance from the card text: ${JSON.stringify(text)}`);
    return Number(match[1]);
  }

  /** 1.5 by default, so at least 1.0 is left after a half day is approved. */
  async requireAnnualBalance(min = 1.5): Promise<number> {
    const balance = await this.annualBalance();
    console.log(`Annual leave balance: ${balance} days`);
    if (balance < min) {
      throw new Error(`Annual leave balance is ${balance} days, under the ${min.toFixed(1)} minimum. Top it up by hand and rerun.`);
    }
    return balance;
  }

  /** The Annual leave balance must equal `expected` (half days, so compared to 2 decimals). */
  async expectBalance(expected: number, label: string): Promise<void> {
    const balance = await this.annualBalance();
    console.log(`Annual leave balance ${label}: ${balance} days (expected ${expected})`);
    expect(balance, `Annual leave balance ${label}`).toBeCloseTo(expected, 2);
  }

  /** Annual leave, Half day (Morning unless told otherwise), one date, own reason. Ends on the success toast. */
  async requestLeave({ date }: LeaveDate, reason: string, halfDay: 'Morning' | 'Afternoon' = 'Morning') {
    await this.page.getByRole('button', { name: 'Request Leave' }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Request Leave' });
    await expect(dialog).toBeVisible();

    await choose(this.page, dialog.getByRole('combobox', { name: 'Leave Type' }), 'Annual leave');
    await dialog.getByText('Half day', { exact: true }).click();
    const period = dialog.getByRole('combobox', { name: 'Half Day Period' });
    await choose(this.page, period, halfDay);

    // Hold the element itself: once a date is picked, its "Select date" text is gone and a locator would lose it.
    const dateField = await dialog
      .getByPlaceholder('Select date')
      .or(dialog.getByRole('button', { name: 'Select date' }))
      .first()
      .elementHandle();
    if (!dateField) throw new Error('No "Select date" field in the Request Leave dialog');
    await dateField.click();
    await this.pickDate(date);
    const shown = await dateField
      .evaluate((el) => (el instanceof HTMLInputElement ? el.value : el.textContent ?? ''))
      .catch(() => '(could not read the Date field)');
    console.log(`Date field shows: ${shown.trim()}`);

    await dialog.getByPlaceholder('Enter reason for leave (optional)').fill(reason);
    await dialog.getByRole('button', { name: 'Submit Request', exact: true }).click();
    const ok = this.page.getByText('Leave request created successfully').first();
    // shortcut: error shapes are Ant Design's message, notification and form validation; widen if a failure prints "(none found)".
    const problem = this.page
      .locator('.ant-message-error, .ant-notification-notice-error')
      .or(dialog.locator('.ant-form-item-explain-error'));
    // Wait for success or an error together, so a short-lived error message is read before it disappears.
    await expect(ok.or(problem).first()).toBeVisible().catch(() => {});
    if (await ok.isVisible()) return;
    const texts = (await problem.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
    console.log(`Submit failed, error/validation text: ${texts.join(' | ') || '(none found)'}`);
    throw new Error(`No "Leave request created successfully" after Submit Request: ${texts.join(' | ') || '(no error text found)'}`);
  }

  /** Calendar is open. Clicks the next arrow until the target month and year show, then the day. Never touches BS or the dropdowns. */
  private async pickDate(date: Date) {
    // The calendar is an Ant Design popover (role=tooltip); day buttons are named like "December 3, 2026".
    const popup = this.page.getByRole('tooltip').filter({ hasText: 'Anno Domini' });
    await expect(popup).toBeVisible();
    const name = `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
    const day = popup.getByRole('button', { name, exact: true });
    for (let i = 0; !(await day.isVisible()); i++) {
      if (i >= 24) throw new Error(`Calendar never showed ${name} after 24 next clicks`);
      await popup.getByRole('button', { name: 'right', exact: true }).click();
    }
    await day.click();
    // Escape only while the calendar is still open, so it never closes the Request Leave dialog.
    await this.page.getByText('Anno Domini').waitFor({ state: 'hidden', timeout: 2_000 }).catch(() => this.page.keyboard.press('Escape'));
  }

  async search(reason: string) {
    await this.page.getByRole('textbox', { name: /search by employee/i }).fill(reason);
  }

  row(reason: string) {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('cell', { name: reason, exact: true }) });
  }

  async expectOneRow(reason: string) {
    const row = this.row(reason);
    await expect(row, `exactly one row with reason ${reason}`).toHaveCount(1);
    return row;
  }

  /**
   * Positive anchor before any absence check: the table's Status header is visible, then no loading spinner on 3 polls in a row
   * (500 ms apart; /notifications showed no spinner for its first 0.5 s, then a spinner over a placeholder). A timeout fails the
   * test; it never reads as "no row".
   * shortcut: antd also shows a "No data" row while loading, so the spinner is the only loaded signal; a load that starts more than
   * 1.5 s after the header shows would slip through. If that ever happens, anchor on the table's API response instead.
   */
  async expectTableLoaded(what: string) {
    await expect(this.page.getByRole('columnheader', { name: 'Status' }).first(), `${what}: table header (page loaded)`).toBeVisible();
    const spinner = this.page.locator('.ant-table .ant-spin-spinning');
    let streak = 0;
    await expect
      .poll(async () => (streak = (await spinner.count()) === 0 ? streak + 1 : 0), { message: `${what}: table still loading`, intervals: [500], timeout: 20_000 })
      .toBeGreaterThanOrEqual(3);
  }

  /** Absent check: table loaded first (expectTableLoaded), then 3 polls in a row, 1 s apart, with no matching row. A match resets the streak and fails at timeout. */
  async expectNoRow(reason: string) {
    await this.expectTableLoaded(`no row with reason ${reason}`);
    let streak = 0;
    await expect
      .poll(
        async () => {
          streak = (await this.row(reason).count()) === 0 ? streak + 1 : 0;
          return streak;
        },
        { message: `no row with reason ${reason}`, intervals: [1_000], timeout: 20_000 },
      )
      .toBeGreaterThanOrEqual(3);
  }

  /** Print only: opens the tab, searches the reason, reports the row and its buttons. Clicks nothing except the tab. Returns the buttons, or null when no row shows. */
  async peek(reason: string, who: string, tabName: 'Team Requests' | 'All Requests'): Promise<string[] | null> {
    await this.goto();
    // Tabs render after their data loads; a tab still missing after the expect timeout is a failure, never "cannot see".
    const tab = this.page.getByRole('tab', { name: tabName });
    await expect(tab, `${tabName} tab not found for ${who}`).toBeVisible();
    await this.tab(tabName);
    await this.search(reason);
    const row = this.row(reason);
    // shortcut: 5 s wait, so "not visible" is a print, not a proof of absence; use expectNoRow when asserting.
    await row.first().waitFor({ timeout: 5_000 }).catch(() => {});
    const n = await row.count();
    if (n === 0) {
      console.log(`${who}: ${tabName}: row not visible`);
      return null;
    }
    if (n > 1) throw new Error(`${who}: ${tabName}: ${n} rows match ${reason}, expected one`);
    const buttons = (await row.first().getByRole('button').allInnerTexts()).map((b) => b.trim()).filter(Boolean);
    console.log(`${who}: ${tabName}: ${n} row(s), buttons: ${buttons.join(' | ') || '(none)'}`);
    return buttons;
  }

  /** Must see: the row shows on the tab with every button in `buttons`. Returns all its buttons. */
  async expectSees(reason: string, who: string, tabName: 'Team Requests' | 'All Requests', buttons: readonly string[]): Promise<string[]> {
    const shown = await this.peek(reason, who, tabName);
    if (!shown) throw new Error(`${who} cannot find ${reason} on ${tabName}`);
    const missing = buttons.filter((b) => !shown.includes(b));
    if (missing.length) throw new Error(`${who}: ${tabName}: ${reason} has no ${missing.join(', ')} (buttons: ${shown.join(' | ') || 'none'})`);
    return shown;
  }

  /** Confirmed rule: once approved or rejected, the row still shows on the tab with no Approve or Reject. Returns its buttons. */
  async expectDecided(reason: string, who: string, tabName: 'Team Requests' | 'All Requests' = 'All Requests'): Promise<string[]> {
    const shown = await this.expectSees(reason, who, tabName, []);
    const left = shown.filter((b) => b === 'Approve' || b === 'Reject');
    expect(left, `${who}: ${tabName}: Approve/Reject still shown after the decision`).toEqual([]);
    return shown;
  }

  /**
   * Must not see: the tab is missing for this user, or searching the reason shows no row (expectNoRow).
   * The tab set is read only after a positive anchor: the tab list shows a tab and the default tab's table has loaded.
   * Any timeout fails; nothing is read as "cannot see" because it did not appear in time.
   */
  async expectCannotSee(reason: string, who: string, tabName: 'Team Requests' | 'All Requests'): Promise<void> {
    await this.goto();
    await expect(this.page.getByRole('tab').first(), `${who}: Leave tabs rendered`).toBeVisible();
    await this.expectTableLoaded(`${who}: default Leave tab`);
    // shortcut: assumes every tab is decided once the default table has loaded; if a tab ever appears later than that, anchor on its API response.
    const hasTab = (await this.page.getByRole('tab', { name: tabName }).count()) > 0;
    if (!hasTab) {
      console.log(`${who}: ${tabName}: tab not found (cannot see)`);
      return;
    }
    await this.tab(tabName);
    await this.expectTableLoaded(`${who}: ${tabName}`);
    await this.search(reason);
    await this.expectNoRow(reason);
    console.log(`${who}: ${tabName}: no row (cannot see)`);
  }

  /** Clicks "Refer to HR" on the test's own row. Any dialog: screenshot, print title, fields and buttons, click nothing, stop. */
  async referToHr(reason: string) {
    const row = await this.expectOneRow(reason);
    const before = await row.innerText();
    await row.getByRole('button', { name: 'Refer to HR' }).click();
    const dialog = this.page.getByRole('dialog').or(this.page.getByRole('alertdialog'));
    const message = this.page.locator('.ant-message-notice, .ant-notification-notice');
    // shortcut: 5 s for a dialog, a message or the row changing; the status printed afterwards shows what really happened.
    await expect
      .poll(
        async () =>
          (await dialog.first().isVisible())
            ? 'dialog'
            : (await message.first().isVisible())
              ? 'message'
              : (await row.count()) === 0 || (await row.first().innerText({ timeout: 1_000 }).catch(() => '')) !== before
                ? 'changed'
                : 'waiting',
        { timeout: 5_000 },
      )
      .not.toBe('waiting')
      .catch(() => {});
    if (await dialog.first().isVisible()) {
      const d = dialog.first();
      const title =
        (await d.locator('.ant-modal-title').first().innerText().catch(() => '')) || (await d.getAttribute('aria-label')) || '(no title)';
      const body = (await d.innerText()).replace(/\s+/g, ' ');
      // Labels plus every text box as placeholder="value", so an unlabelled box is still reported.
      const fields = [
        ...(await d.locator('label').allInnerTexts()).map((t) => t.trim()).filter(Boolean),
        ...(await d.getByRole('textbox').evaluateAll((els) =>
          els.map((e) => {
            const box = e as HTMLInputElement | HTMLTextAreaElement;
            return `${box.placeholder || box.getAttribute('aria-label') || '(textbox)'}=${JSON.stringify(box.value)}`;
          }),
        )),
      ];
      const buttons = (await d.getByRole('button').allInnerTexts()).map((b) => b.trim()).filter(Boolean);
      console.log(`Refer to HR dialog: "${title}", fields: ${fields.join(' | ') || '(none)'}, buttons: ${buttons.join(' | ')}`);
      // Only the known confirm: exact title and body, one empty optional note, Cancel and Refer to HR. Anything else stops.
      const known =
        title === 'Refer to HR' &&
        body.includes('HR will be notified and will approve or reject this request. You will no longer decide it.') &&
        fields.length === 1 &&
        fields[0] === 'Note for HR (optional)=""' &&
        buttons.join('|') === 'Cancel|Refer to HR';
      if (!known) {
        await test.info().attach('refer-dialog', { body: await this.page.screenshot(), contentType: 'image/png' });
        throw new Error(`Unknown dialog after Refer to HR, clicked nothing: "${title}"`);
      }
      await d.getByRole('button', { name: 'Refer to HR', exact: true }).click();
      await expect(d).toBeHidden();
      await message.first().waitFor({ timeout: 5_000 }).catch(() => {});
    }
    const texts = (await message.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
    console.log(`Clicked Refer to HR: ${reason}, message: ${texts.join(' | ') || '(none seen)'}`);
  }

  async approve(reason: string) {
    const row = await this.expectOneRow(reason);
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(row.getByText('Pending', { exact: true })).toHaveCount(0);
  }

  /** Clicks Reject on the test's own row, then the known "Reject leave request" dialog's Reject with the optional reason left empty. Any other dialog: screenshot, print title and buttons, click nothing, stop. */
  async reject(reason: string) {
    const row = await this.expectOneRow(reason);
    await row.getByRole('button', { name: 'Reject' }).click();
    const confirm = this.page.getByRole('dialog').filter({ hasText: 'Reject leave request' });
    await confirm.waitFor({ timeout: 5_000 }).catch(() => {});
    if (await confirm.isVisible()) {
      await confirm.getByRole('button', { name: 'Reject', exact: true }).click();
      await expect(row.getByText('Pending', { exact: true })).toHaveCount(0);
      console.log(`Rejected (no reason given): ${reason}`);
      return;
    }
    const dialog = this.page.getByRole('dialog').or(this.page.getByRole('alertdialog'));
    // Wait for whichever comes first: a dialog, or the row leaving Pending.
    await expect
      .poll(async () =>
        (await dialog.first().isVisible())
          ? 'dialog'
          : (await row.getByText('Pending', { exact: true }).count()) === 0
            ? 'done'
            : 'waiting',
      )
      .not.toBe('waiting');
    if (await dialog.first().isVisible()) {
      const d = dialog.first();
      await test.info().attach('reject-dialog', { body: await this.page.screenshot(), contentType: 'image/png' });
      const title =
        (await d.getByRole('heading').first().innerText().catch(() => '')) || (await d.getAttribute('aria-label')) || '(no title)';
      const buttons = (await d.getByRole('button').allInnerTexts()).map((b) => b.trim()).filter(Boolean);
      console.log(`Reject dialog: "${title}", buttons: ${buttons.join(' | ')}`);
      throw new Error(`Dialog after Reject, clicked nothing: "${title}"`);
    }
  }

  /** Cleanup: cancels the test's own request on My Requests, only while it is Pending. Never clicks inside a dialog. */
  async cancelOwn(reason: string) {
    if (!TEST_REASON.test(reason)) throw new Error(`Refusing to cancel "${reason}": not a request created by these tests`);
    await this.goto();
    const row = this.row(reason);
    await row.first().waitFor({ timeout: 10_000 }).catch(() => {});
    const count = await row.count();
    if (count === 0) return;
    if (count > 1) throw new Error(`${count} rows match ${reason}, not cancelling any of them`);
    if (!(await row.getByText('Pending', { exact: true }).isVisible())) {
      console.log(`Not cancelled (not Pending): ${(await row.innerText()).replace(/\s+/g, ' ')}`);
      return;
    }

    await row.getByRole('button', { name: 'Cancel' }).or(row.getByRole('link', { name: 'Cancel' })).click();
    const dialog = this.page.getByRole('dialog').or(this.page.getByRole('alertdialog'));
    const confirm = dialog.filter({ has: this.page.getByText('Cancel Leave Request', { exact: true }) });
    await expect(row.getByText('Cancelled', { exact: true }).or(dialog).first()).toBeVisible();
    if (await confirm.first().isVisible()) {
      // The known confirm for this row only; any other dialog falls through to the stop below.
      await confirm.first().getByRole('button', { name: 'Yes, Cancel', exact: true }).click();
      await expect(row.getByText('Cancelled', { exact: true })).toBeVisible();
      console.log(`Cancelled own request: ${reason}`);
    } else if (await dialog.first().isVisible()) {
      await test.info().attach('cancel-dialog', { body: await this.page.screenshot(), contentType: 'image/png' });
      console.log(`Cancel dialog seen, request left: ${reason}`);
      throw new Error(`Unexpected dialog after Cancel, clicked nothing. Request left: ${reason}`);
    }
  }
}
