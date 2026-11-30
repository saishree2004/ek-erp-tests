import { expect, test } from '@playwright/test';

/**
 * Known bug check (FLOW.md > Known issues). While the bug shows, the test stays green and carries an annotation with the bug ID.
 * The day it stops showing, the soft check fails ("appears fixed") so someone updates the test and FLOW.md. The rest of the test still runs.
 */
export function knownBug(id: string, present: boolean, what: string): void {
  if (present) {
    test.info().annotations.push({ type: id, description: `still present: ${what}` });
    console.log(`${id} still present: ${what}`);
  }
  expect.soft(present, `${id} appears fixed: "${what}" no longer happens. Update this check and FLOW.md > Known issues.`).toBe(true);
}

/** Open question for the lead (FLOW.md > Still open): printed and annotated, never asserted. */
export function openQuestion(text: string): void {
  test.info().annotations.push({ type: 'OPEN QUESTION', description: text });
  console.log(`OPEN QUESTION: ${text}`);
}

/** Leave-flow specs and leave-baseline skip with this unless ALLOW_LEAVE_RUN=1, so a VS Code click or "Run all" never creates leave. */
export const LEAVE_RUN_OFF = 'Leave flow is off (it creates and approves real leave): set ALLOW_LEAVE_RUN=1 or use npm run test:leave / test:leave:only';
