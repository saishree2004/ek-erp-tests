import { test } from '../fixtures';
import { USERS } from '../support/testData';
import { readContractManager, readDeptHead, setContractManager, setDeptHead } from '../setup/orgSetup';

// Writes to the ERP (changes Approval Flow's manager and Engineering's head): runs only with ALLOW_LIVE_PROBE=1.
test.skip(process.env.ALLOW_LIVE_PROBE !== '1', "Writes to the ERP (changes Approval Flow's manager and Engineering's head). Run: ALLOW_LIVE_PROBE=1 npm run probe:org-setup-live");

// Live check of the two setters: set to none, read back, set back, read back. Ends at baseline even on failure.
// Changes only Approval Flow's contract Manager and Engineering's head. Run by path only:
// npm run probe:org-setup-live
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
