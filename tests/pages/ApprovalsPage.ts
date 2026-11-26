import type { Page } from '@playwright/test';

/** /approvals Inbox. BUG-001: the Supervisor's Inbox stays empty, so only the BUG-001 test uses this. */
export class ApprovalsPage {
  constructor(private readonly page: Page) {}

  async openInbox() {
    await this.page.goto('/approvals?tab=inbox');
  }

  inboxItem(reason: string) {
    return this.page.getByText(reason, { exact: true });
  }
}
