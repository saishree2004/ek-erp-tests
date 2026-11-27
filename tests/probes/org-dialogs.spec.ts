import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { USERS } from '../support/testData';
import { ALLOWED_TENANT, assertActiveTenant } from '../setup/orgSetup';

// Read only: as Owner, opens the Edit Contract and Edit Engineering dialogs, prints what is in them, and closes
// them with Cancel or X. Never clicks OK, Save, Update or any option. Also prints where the tenant name shows.
// Run by path only: npx playwright test tests/probes/org-dialogs.spec.ts --project=chromium

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Every element whose own text (not only a child's) contains the tenant name, with its place in the page. */
async function tenantSpots(page: Page): Promise<string[]> {
  return page.evaluate((name) => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('');
      const attr = el.getAttribute('title') ?? el.getAttribute('aria-label') ?? '';
      if (!own.includes(name) && !attr.includes(name)) continue;
      const path: string[] = [];
      for (let e: Element | null = el; e && e !== document.body && path.length < 6; e = e.parentElement) {
        const cls = (e.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
        path.unshift(`${e.tagName.toLowerCase()}${e.getAttribute('role') ? `[role=${e.getAttribute('role')}]` : ''}${cls ? `.${cls}` : ''}`);
      }
      const r = el.getBoundingClientRect();
      out.push(`"${(own || attr).trim()}" at x=${Math.round(r.x)} y=${Math.round(r.y)} visible=${r.width > 0 && r.height > 0} path=${path.join(' > ')}`);
    }
    return out;
  }, ALLOWED_TENANT);
}

/** Names of the buttons and links in a row: accessible name, aria-label, title and icon class. */
async function rowButtons(row: Locator): Promise<string[]> {
  return row.locator('button, a, [role="button"]').evaluateAll((els) =>
    els.map((el, i) => {
      const icon = el.querySelector('[class*="anticon-"], svg[class*="lucide"]')?.getAttribute('class') ?? '';
      return `#${i} <${el.tagName.toLowerCase()}> text="${(el.textContent ?? '').trim()}" aria-label="${el.getAttribute('aria-label') ?? ''}" title="${el.getAttribute('title') ?? ''}" icon="${icon}"`;
    }),
  );
}

/** Labels with their current values, comboboxes, clear icons and buttons of an open dialog. Reads only. */
async function dumpDialog(dialog: Locator): Promise<void> {
  const fields = await dialog.locator('.ant-form-item, [class*="form-item"], label').evaluateAll((els) =>
    els.map((el) => {
      const label = el.querySelector('label')?.textContent ?? (el.tagName === 'LABEL' ? el.textContent : '') ?? '';
      const inputs = Array.from(el.querySelectorAll('input, textarea')).map(
        (i) => `${(i as HTMLInputElement).type || i.tagName}:"${(i as HTMLInputElement).value}" placeholder="${i.getAttribute('placeholder') ?? ''}"`,
      );
      const selected = Array.from(el.querySelectorAll('.ant-select-selection-item, .ant-select-selection-placeholder, .ant-picker-input input')).map(
        (s) => `shown:"${(s as HTMLInputElement).value ?? s.textContent}"`,
      );
      const clear = el.querySelector('.ant-select-clear, .ant-picker-clear, [aria-label*="clear" i]') ? ' CLEAR-ICON' : '';
      return `${(label || '').trim()} | ${[...inputs, ...selected].join(' ; ')}${clear}`;
    }),
  );
  console.log(['Fields:', ...Array.from(new Set(fields))].join('\n    '));
  const buttons = await dialog.locator('button').evaluateAll((els) =>
    els.map((b) => `"${(b.textContent ?? '').trim()}" aria-label="${b.getAttribute('aria-label') ?? ''}" type="${b.getAttribute('type') ?? ''}"`),
  );
  console.log(['Buttons:', ...buttons].join('\n    '));
}

/** HTML of the form item labelled `label`, before and after hovering its control (hover shows a clear icon). Reads only. */
async function fieldHtml(dialog: Locator, label: string): Promise<void> {
  const item = dialog.locator('.ant-form-item').filter({ has: dialog.page().locator('label', { hasText: label }) }).first();
  const html = () => item.evaluate((el) => el.outerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>').replace(/ style="[^"]*"/g, '').slice(0, 2500));
  console.log(`${label} field HTML:\n${await html()}`);
  await item.locator('.ant-form-item-control').hover();
  await dialog.page().waitForTimeout(500);
  console.log(`${label} field HTML after hover:\n${await html()}`);
}

/** Closes with Cancel, else the X. Never any other button. */
async function closeDialog(page: Page, dialog: Locator): Promise<void> {
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  const x = dialog.getByRole('button', { name: /^close$/i });
  if (await cancel.count()) await cancel.first().click();
  else await x.first().click();
  await expect(dialog).toBeHidden();
  console.log('Closed with Cancel or X, nothing saved.');
  void page;
}

/** Clicks only a row button that looks like Edit (name, label, title or pencil icon). Stops if there is none or several. */
async function clickEdit(row: Locator, what: string): Promise<void> {
  // Only a real button holding the pencil icon. (The icon span itself carries aria-label="edit", so match the button.)
  const edit = row.locator('button:has(.anticon-edit)');
  const n = await edit.count();
  if (n !== 1) throw new Error(`${what}: found ${n} edit-looking buttons, not 1. Stopping without clicking.`);
  await edit.click();
}

test('Probe: org setup dialogs and where the tenant name shows (read only)', async ({ page, asUser }) => {
  await asUser(USERS.owner, 'reads the contract and department dialogs, saves nothing', async () => {
    console.log(['Tenant name on /dashboard:', ...(await tenantSpots(page))].join('\n    '));

    await page.goto('/hr/contracts');
    const header = page.getByRole('row').first();
    await header.waitFor();
    console.log(`Contracts header: ${clean(await header.innerText())}`);
    console.log(['Tenant name on /hr/contracts:', ...(await tenantSpots(page))].join('\n    '));
    await assertActiveTenant(page);
    console.log('assertActiveTenant passed on /hr/contracts');
    await page.getByRole('row').nth(1).waitFor();
    for (const t of (await page.getByRole('row').allInnerTexts()).slice(1, 25)) console.log(`  contract row: ${clean(t)}`);
    const rows = page.getByRole('row').filter({ has: page.getByRole('cell').first().filter({ hasText: /^\s*(Employee|Approval Flow)\b/ }) });
    const n = await rows.count();
    console.log(`Rows for Approval Flow: ${n}`);
    for (let i = 0; i < n; i++) {
      console.log(`  row ${i}: ${clean(await rows.nth(i).innerText())}`);
      console.log(['  buttons:', ...(await rowButtons(rows.nth(i)))].join('\n      '));
    }
    // The main table row: first cell "Employee" (Approval Flow's employee record) and status Active.
    const active = page.getByRole('row').filter({ hasText: /^\s*Employee/ }).filter({ hasText: 'Active' });
    console.log(`Main-table Active rows for Employee: ${await active.count()}`);
    if ((await active.count()) === 1) {
      await active.locator('button:has(.anticon-more)').click();
      const items = page.getByRole('menuitem');
      await items.first().waitFor();
      console.log(`Row menu items: ${(await items.allInnerTexts()).map(clean).join(' | ')}`);
      const edit = items.filter({ hasText: /^\s*Edit\b/ });
      if ((await edit.count()) !== 1) {
        console.log('Not exactly one Edit item: closing the menu with Escape, opening nothing.');
        await page.keyboard.press('Escape');
      } else {
        await edit.click();
        const dialog = page.getByRole('dialog').filter({ hasText: 'Edit Contract' });
        await expect(dialog).toBeVisible();
        await dumpDialog(dialog);
        await fieldHtml(dialog, 'Manager');
        await closeDialog(page, dialog);
      }
    }

    await page.goto('/hr/departments');
    await page.getByText('Engineering').first().waitFor();
    for (const t of (await page.getByRole('row').allInnerTexts()).slice(0, 8)) console.log(`  department row: ${clean(t)}`);
    const eng = page.getByRole('row').filter({ hasText: /Engineering/ });
    console.log(`Engineering rows: ${await eng.count()}`);
    const engRow = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Engineering', exact: true }) });
    console.log(`Engineering row (exact cell): ${(await engRow.count()) === 1 ? clean(await engRow.innerText()) : `${await engRow.count()} matches`}`);
    if ((await engRow.count()) === 1) {
      console.log(['  buttons:', ...(await rowButtons(engRow))].join('\n      '));
      await clickEdit(engRow, 'Engineering row');
      const dialog = page.getByRole('dialog').filter({ hasText: 'Edit Engineering' });
      await expect(dialog).toBeVisible();
      await dumpDialog(dialog);
      await fieldHtml(dialog, 'Head of department');
      await closeDialog(page, dialog);
    }
  });
});
