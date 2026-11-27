import { test } from '../fixtures';
import { USERS } from '../support/testData';
import { readContractManager, readDeptHead, setContractManager, setDeptHead } from '../setup/orgSetup';

// Live check of the two setters: set to none, read back, set back, read back. Ends at baseline even on failure.
// Changes only Approval Flow's contract Manager and Engineering's head. Run by path only:
// npx playwright test tests/probes/org-setup-live.spec.ts --project=chromium
test('Live: setContractManager and setDeptHead round trip', async ({ page, asUser }) => {
  await asUser(USERS.owner, 'round-trips the manager and the head', async () => {
    try {
      console.log(`Start: manager ${await readContractManager(page)}, head ${await readDeptHead(page)}`);
      await setContractManager(page, USERS.employee, null);
      console.log(`Read back: manager ${await readContractManager(page)}`);
      await setContractManager(page, USERS.employee, USERS.supervisor);
      console.log(`Read back: manager ${await readContractManager(page)}`);
      await setDeptHead(page, 'Engineering', null);
      console.log(`Read back: head ${await readDeptHead(page)}`);
      await setDeptHead(page, 'Engineering', USERS.head);
      console.log(`Read back: head ${await readDeptHead(page)}`);
      await setContractManager(page, USERS.employee, USERS.supervisor); // idempotent: must be a no-op
      await setDeptHead(page, 'Engineering', USERS.head);
    } finally {
      // Baseline again if a step above failed midway; no-ops when already there.
      await setContractManager(page, USERS.employee, USERS.supervisor).catch((e) => console.log(`RESTORE FAILED manager: ${e}`));
      await setDeptHead(page, 'Engineering', USERS.head).catch((e) => console.log(`RESTORE FAILED head: ${e}`));
    }
  });
});
