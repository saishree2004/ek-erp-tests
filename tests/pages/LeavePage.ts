import { expect, test, type Locator, type Page } from '@playwright/test';
import { TEST_REASON, type LeaveDate } from '../support/testData';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Pick from an Ant Design Select: open it, then click the option text in the open list (its role=option copies are hidden). */
async function choose(page: Page, box: Locator, label: string) {
  await box.click();
  await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').getByText(label, { exact: true }).click();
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

  async tab(name: string) {
    await this.page.getByRole('tab', { name }).click();
  }

  /** The "left" figure on the Annual leave balance card. */
  async annualBalance(): Promise<number> {
    // shortcut: the balance card has no role, so find the innermost div holding "Annual leave" and "left". Use a role once codegen shows one.
    const card = this.page
      .locator('div')
      .filter({ has: this.page.getByText('Annual leave', { exact: true }) })
      .filter({ hasText: /left|remaining|available/i })
      .last();
    await expect(card).toBeVisible();
    const text = await card.innerText();
    const match = text.match(/(\d+(?:\.\d+)?)\s*(?:days?\s*)?(?:left|remaining|available)/i);
    if (!match) throw new Error(`Could not read the Annual leave balance from the card text: ${JSON.stringify(text)}`);
    return Number(match[1]);
  }

  async requireAnnualBalance(min = 1.0) {
    const balance = await this.annualBalance();
    console.log(`Annual leave balance: ${balance} days`);
    if (balance < min) {
      throw new Error(`Annual leave balance is ${balance} days, under the ${min.toFixed(1)} minimum. Top it up by hand and rerun.`);
    }
  }

  /** Annual leave, Half day (Morning), one date, own reason. Ends on the success toast. */
  async requestLeave({ date }: LeaveDate, reason: string) {
    await this.page.getByRole('button', { name: 'Request Leave' }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Request Leave' });
    await expect(dialog).toBeVisible();

    await choose(this.page, dialog.getByRole('combobox', { name: 'Leave Type' }), 'Annual leave');
    await dialog.getByText('Half day', { exact: true }).click();
    await choose(this.page, dialog.getByRole('combobox', { name: 'Half Day Period' }), 'Morning');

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
    await expect(this.page.getByText('Leave request created successfully').first()).toBeVisible();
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

  /** Absent check: 3 polls in a row, 1 s apart, with no matching row. A match resets the streak and fails at timeout. */
  async expectNoRow(reason: string) {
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

  /** Team Requests search by reason must find nothing. A missing tab also counts as "cannot see". */
  async expectNotInTeamRequests(reason: string, who: string) {
    await this.goto();
    await this.page.getByRole('tab').first().waitFor().catch(() => {});
    const teamTab = this.page.getByRole('tab', { name: 'Team Requests' });
    if ((await teamTab.count()) === 0) {
      console.log(`${who}: no Team Requests tab, counts as cannot see`);
      return;
    }
    await teamTab.click();
    await this.search(reason);
    await this.expectNoRow(reason);
  }

  async approve(reason: string) {
    const row = await this.expectOneRow(reason);
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(row.getByText('Pending', { exact: true })).toHaveCount(0);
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
    if (!(await row.getByText('Pending', { exact: true }).isVisible())) return;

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
