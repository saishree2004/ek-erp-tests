# Leave approval flow - EK ERP (dev)

## Environment (confirmed)
- Dev site: erp-dev.ekrasunya.com.np (banner: "Development environment: for testing only")
- BASE_URL, MGR_USER, MGR_PASS come from .env via dotenv. Never hardcode, print or log them. Never open .env.
- Do not use any ERP connector or MCP server. Only Playwright tests against BASE_URL.
- Login with MGR_USER / MGR_PASS lands on /platform (Platform Dashboard), shown as "Demo Superadmin, Platform Superadmin".
- Platform sidebar: Dashboard, Tenants, Users, Plans, Fiscal Years, Tax Templates, Blog Posts, Contact Submissions, Content Pages, Support, Partner Hub.
- Platform has 4 organisations, each with an "Enter" button: tenant_doc_ownership_spec, EK Demo Services, EK Demo Trading, EK ERP Demo.

## Hard scope (enforced in tests/setup/orgSetup.ts)
- Only tenant: EK Demo Services. Only users: Approval Flow, Supervisor, Test, Head, Owner. Never touch any other tenant or user.
- orgSetup.ts holds the allowlist (ALLOWED_TENANT, ALLOWED_USERS). Every helper checks it before doing anything and throws if the target is not on it.
- Before every write, the helper asserts the active tenant shown in the UI is EK Demo Services. On Platform, act only on Test's EK Demo Services membership, never its other memberships.
- Department change is limited to Engineering's head field (Head <-> none). Contract change is limited to Approval Flow's current contract Manager field (Supervisor <-> none). Role change is limited to Test's EK Demo Services role (HR Admin <-> Employee); Test is never left with zero roles.
- These three settings are the only exception to "never change users, employees, departments or settings" below, and each is read before any change.
- Unit check: tests/setup/orgSetup.guard.spec.ts calls each helper with out-of-scope targets and expects a ScopeError before the page is used.
- Narrowed override (agreed 27 Nov 2026): tests may change only these three settings, only for these test users, and must read each value first and change it only if it differs.
- Test is never left with zero roles. For Scenario E, Test's role is swapped from HR Admin to Employee, never removed; restore swaps it back to HR Admin. (A user with no role lands on /onboarding and cannot be impersonated.)
- assertActiveTenant (confirmed by probe, 27 Nov 2026): reads the tenant chip in the top header (header > span.sm:flex > span.truncate) and throws unless it shows exactly "EK Demo Services". The chip is hidden on narrow screens, so it needs the desktop viewport.
- Test's role can only be changed on Platform > Users > Test > three-dot > "Add to Tenant" ("Assign Test to Tenant": Tenant, Role (Owner, Admin, HR Admin, Finance, Manager, Employee), "Counts as staff", OK). There is no known screen inside the tenant. Until reassigning is shown to change the role in place, tests do not change Test's role: a preflight reads it and stops the run if it is wrong for the step. Built as requireTestRole in orgSetup.ts (option ii): every leave spec calls it first; A to D2 and BUG-001 need hr_admin, E needs employee. Proved 27 Nov: E stopped with "Test's role in EK Demo Services is "hr_admin", this step needs "employee"" before any request.

## Org setup screens (confirmed from screenshots, 27 Nov 2026, as Owner)
- Contract manager: /hr/contracts, "Edit Contract" dialog. Fields: Employee ("Employee", emp 001 = Approval Flow), Manager (combobox "Search and select manager...", list "This company" with name and email per option), Contract Type, Department, Designation, Start Date, End Date. Pick the manager by email. The list also holds non-test people (Hari Shrestha, Maya Gurung): never pick them.
- Contract end date: the End Date field in the same dialog. Extended by hand to Jan 31, 2027 (27 Nov).
- Department head: /hr/departments, pencil icon on the Engineering row opens "Edit Engineering". Field "Head of department (optional)" ("Search and select employee..."), buttons Cancel and OK.
- Probe tests/probes/org-dialogs.spec.ts (27 Nov 2026, read only, closed with Cancel): Approval Flow's current contract is the main-table row whose first cell is "Employee" and whose status is Active (the "Expiring" box above also lists it, with only a Renew button). Its three-dot menu holds Edit, Contract Document, Terminate, Delete; only Edit is ever clicked. The Edit Contract save button is "Update". Engineering's pencil is the row button holding the edit icon; "Edit Engineering" saves with OK. The menu items share role menuitem with the sidebar, so scope them to the dropdown.
- Clearing (probe 27 Nov 2026, baseline restored): Manager (input #manager_pick) and Head (input #head_employee_id) are antd selects with allow-clear; a filled one holds a close-circle clear button (.ant-select-clear). setContractManager and setDeptHead clear with it, or type the name and pick the single option matching the email (else the exact name), assert the active tenant, save (Update / OK), then reopen and read the value back. Live round trip passed 27 Nov: manager Supervisor -> none -> Supervisor, head Head -> none -> Head, repeat calls were no-ops (tests/probes/org-setup-live.spec.ts, run by path only).

## Test organisation and safety rules
- Test organisation: EK Demo Services (tenant slug: ekdemo-services). Never use any other org.
- The org is shared demo data and may hold other people's requests and older "New Leave Request" notifications.
- NEVER approve, reject, edit, cancel or delete anything the test did not create itself.
- Find the test's own request only by its unique reason text, never by "first row" or "latest".
- Never assume a baseline of zero pending requests or notifications.
- Never click "Mark all read" on notifications.
- Only use the test users listed below. Never change other users, employees, departments or settings.
- Cleanup removes only what the test created.

## Users and impersonation (confirmed)
- Platform > Users (/platform/users) lists users with columns Name, Tenants, Status, Last Login, Actions (three-dot menu). It has a search box and Status and Tenant filters.
- Row order changes. Always find a user with the search box, by email, never by row position.
- Three-dot menu options: Login as user, Add to Tenant, Email, Reset Password, Suspend.
- Tests may ONLY click "Login as user". Never click Add to Tenant, Email, Reset Password or Suspend, and never change any user's role or tenant. (Only exception: the Hard scope settings above. Test's role is not one of them until the Platform role change is proven safe.)
- The Platform > Users tenant chip shows only the slug ("ekdemo-services") with a "Remove from EK Demo Services" x inside it; it has no role tooltip (checked 27 Nov 2026). Never click the x. Roles are read on Platform > Tenants > EK Demo Services > "Users & Roles" (columns User, Phone, Roles, Type, Since; no controls in the rows).
- Test users (all in tenant ekdemo-services, all active):
  - Owner: owner@saishreechand.com.np (role tenant_owner) = the Admin/Owner
  - Head: depthead@saishreechand.com.np = Department Head
  - Supervisor: supervisor@saishreechand.com.np = Supervisor, and the manager of the employee below
  - Test: test@saishreechand.com.np (role hr_admin) = HR Admin
  - Approval Flow: approvalflow@saishreechand.com.np = the Employee who applies for leave (manager: Supervisor)
- Demo Superadmin, the superadmin (MGR_USER in .env), is a separate platform account with no tenants. It is NOT the Admin/Owner.
- Any other user on the Users page (for example "Testing Nepal") is not a test user. Never log in as them or change them.
- Employee's department: "Engineering". Department head: Head. Members: Approval Flow (employee record named "Employee"), Supervisor, Head.
- "Login as user" opens a confirmation dialog ("Login as user?" with Cancel and a red "Login as user" button). Click the red button in the dialog.
- After confirming, the browser lands on /dashboard inside the impersonated user's org (EK Demo Services). No need to click "Enter" on /platform. The header shows the user's name and role, for example "Approval Flow, Employee".
- A user with no role in the org (Test with the HR Admin role removed, 26 Nov 2026) lands on /onboarding after "Login as user", not /dashboard. The test fails there and Exit then times out, so check the impersonation banner by hand after such a failure. Scenario E leaves Test out for this reason.
- While impersonating, an amber banner shows at the top of every page: "Impersonating <name> (<email>) - acting as this user. Changes apply to their account." Its "Exit" button returns to the superadmin session. After Exit, wait for the URL path /platform or /auth/select-tenant before continuing (both are the superadmin session).
- Employee sidebar: Dashboard, Approvals, Chat, Me (My Profile, My Contracts, Signatures, Payslips, My Leave, Calendar, and more). Never click Check in or any other action the test does not need.
- The Supervisor user's role label is "Employee". Supervisor is a manager relationship, not a separate role.
- Notifications and the Team Requests table show the requester as "Employee", while the user account is called Approval Flow. Match requests by reason text, never by name.
- Impersonation may be stored per superadmin, not per browser session. Impersonate ONE role at a time, in order, and Exit before the next one. Do not run several impersonated roles at once until this is proven safe.

## Approval chain (escalation order)
Employee applies -> Supervisor
  -> if Supervisor not available: Department Head
  -> if both not available: HR Admin
  -> if none available: Admin/Owner
Any approver with "Refer to HR" can also hand the decision to HR (Scenario D1).

"Not available" means: <how the ERP decides, e.g. inactive / out of office / delegate. Avoid "on approved leave", which is circular>
- Scenario C and D1 setup (by hand, 26 Nov 2026): Approval Flow's contract has NO manager (Supervisor removed). The request then goes to the Dept Head.
- Scenario D2 setup (by hand, 26 Nov 2026): Approval Flow's contract has NO manager AND Engineering has NO head (Head removed). The request then goes to the HR Admin.
- Scenario E setup (by hand, 26 Nov 2026): Approval Flow's contract has NO manager, Engineering has NO head AND Test has NO HR Admin role. The request then goes to the Admin/Owner. From 27 Nov, Test gets the Employee role instead of no role.
- Restore after Scenarios C, D1, D2 and E, by hand: set the manager on Approval Flow's contract back to Supervisor, set Engineering's head back to Head, and give Test the HR Admin role again. Do not run Scenario A or B until all three are done.
- Built (branch test/leave-full-flow): tests/setup/orgSetup.ts sets the manager and the head itself (setContractManager, setDeptHead); Test's role stays a manual step checked by a preflight. "npm run test:leave" does the whole setup and restore, see "Full run" below.

## Visibility rule
A leave request goes to the current responsible approver, who gets the "New Leave Request" notification.
By design, the Admin/Owner and the HR Admin see every request under All Requests (whether HR Admin may act while someone else is the approver is an OPEN QUESTION, see Still open) and are not meant to get a notification while someone else is on the reporting line. In D1 and D2 the Owner was notified anyway (BUG-002, see Known issues).
By design, the Department Head sees their department's (Engineering's) requests in Team Requests, with Approve, Reject and Refer to HR. A user who heads no department and manages nobody has no Team Requests tab.
After "Refer to HR", the HR Admin gets "Leave Request Referred to HR".

Confirmed requirements (lead, 30 Nov 2026; hard assertions in the specs):
- R1. A Supervisor who is not the employee's manager cannot see the request (Team Requests: no row, or no tab) and is not notified. Checked in C, D2 and E; the Head off the reporting line is held to the same rule in D2 and E.
- R2. After "Refer to HR", the Head sees "Pending With HR" with no Approve, Reject or Refer to HR buttons. Checked in D1.
- R3. While a request is Pending, the Owner sees it on All Requests with Approve and Reject (checked in A). Once anyone has approved or rejected it, the Owner and HR Admin still see the row on All Requests but with no Approve or Reject (expectDecided: Owner in A, B, C, D1, D2, E; HR Admin in A, B, C, D1, D2).

| Scenario | Responsible approver | Also sees it | Must NOT see it |
|---|---|---|---|
| A/B. Supervisor available | Supervisor | Admin/Owner, HR Admin (All Requests), Dept Head | (none) |
| C. No manager on the contract | Dept Head | Admin/Owner, HR Admin (All Requests) | Supervisor |
| D1. No manager, Head refers to HR | HR Admin (All Requests, not Team Requests) | Admin/Owner (All Requests), Dept Head (Team Requests, "Pending With HR", no buttons) | Supervisor (not checked in D1) |
| D2. No manager, no Engineering head | HR Admin (All Requests only) | Admin/Owner (All Requests) | Supervisor, Dept Head (no Team Requests tab) |
| E. No manager, no Engineering head, no HR Admin role | Admin/Owner (All Requests) | (none checked) | Supervisor, Dept Head (no Team Requests tab), Test (employee role in E: no row on All Requests or Team Requests) |

Automated run of Scenario A (26 Nov 2026, passed): Supervisor found and approved the request. Owner saw it under All Requests with Approve and Reject. Head saw it Pending in Team Requests with Approve, Reject and Refer to HR (by design). HR Admin (Test) was checked on Team Requests only and did not see it there; the A test now checks All Requests instead (print only, not yet run). (The manual run on 25 Nov 2026 reported that Head saw nothing; the automated run showed otherwise.)

Automated run of Scenario C (26 Nov 2026, passed): with no manager on the contract, Head got "New Leave Request", saw the request Pending in Team Requests with Approve, Reject and Refer to HR, and approved it (AT-261126080836, Dec 9, 2026, status "Approved by Head"). Supervisor did not see it on Team Requests. HR Admin (Test) and Owner saw it under All Requests with Approve and Reject, and got no notification (peek-only run AT-261126082803, Dec 10, cancelled). The employee got "Leave Request Approved".

Automated run of Scenario D1 (26 Nov 2026, passed): with no manager on the contract, Head clicked "Refer to HR" and confirmed the "Refer to HR" dialog with the note left empty. No success message was seen. Head's row then showed "Pending With HR" with no buttons. HR Admin (Test) got "Leave Request Referred to HR" ("Head referred Employee's Annual leave leave request (2026-12-10 to 2026-12-10) to HR for a decision."), saw the request under All Requests with Approve and Reject (not on Team Requests) and approved it (AT-261126105129, Dec 10, 2026). The employee saw "Approved by Test" and got "Leave Request Approved". The Owner also got the "Referred to HR" notification (BUG-002) and, after approval, saw "Cancel leave" on the row (open question).

Automated run of Scenario D2 (26 Nov 2026, passed): with no manager on the contract and no Engineering head, HR Admin (Test) got "New Leave Request" ("Employee has submitted a Annual leave leave request from 2026-12-14 to 2026-12-14."), saw the request under All Requests only (not Team Requests) with Approve and Reject, and approved it (AT-261126110145, Dec 14, 2026). The employee saw "Approved by Test" and got "Leave Request Approved". Supervisor did not see it on Team Requests and got no notification. Head had no Team Requests tab and got no notification. The Owner also got the "New Leave Request" notification (BUG-002) and, after approval, saw "Cancel leave" on the row.

Automated run of Scenario E (26 Nov 2026, passed): with no manager on the contract, no Engineering head and Test without the HR Admin role, the Owner got "New Leave Request" ("Employee has submitted a Annual leave leave request from 2026-12-15 to 2026-12-15."), saw the request under All Requests with Approve and Reject, and approved it (AT-261126112428, Dec 15, 2026). The employee saw "Approved by Owner" and got "Leave Request Approved". Supervisor did not see it on Team Requests and got no notification. Head had no Team Requests tab and got no notification. The Owner got one "New Leave Request" for this request. An earlier E run (AT-261126111527, Dec 15) failed when "Login as user" for Test landed on /onboarding; that request was cancelled by hand.

## Pages and UI labels (confirmed from a manual run)
- Leave page: /leave, titled "Leave Management". Reach it from the sidebar (Me > My Leave) or the dashboard Quick Action "Request Leave".
- The Leave page has tabs "My Requests" and "Team Requests" (/leave?tab=team). Approvers act on the Team Requests tab. For the Owner, the tabs are "All Requests", "Team Requests" and "Manage Quotas". The HR Admin also has "All Requests" and acts there. Tabs render after their data loads, so wait for the tab; a missing tab is a test failure, never "cannot see", except in the D2 and E print-only checks, where Supervisor and Head print "tab not found".
- Stat cards (Pending Requests, Approved This Month, Rejected) and Leave Balances cards include older requests. Never use them to decide anything.
- Leave types: Annual leave, Sick Leave, Unpaid leave.
- "+ Request Leave" button (top right of the Leave page) opens a dialog titled "Request Leave".
- Dialog fields: Leave Type (required dropdown, placeholder "Select leave type"), Duration (Full day / Half day / Hours, default Full day), Start Date (required), End Date (required), Reason (optional textarea, placeholder "Enter reason for leave (optional)").
- Choosing "Half day" adds a required "Half Day Period" dropdown (Morning / Afternoon) and replaces Start Date and End Date with one "Date" field.
- Dropdown lists can stay open for a moment after choosing an option and cover the next field. A click on an option can also be dropped while the page behind is still re-rendering (Scenario C, 27 Nov: list stayed open with Annual leave highlighted, field still "Select leave type"). choose() (tests/pages/LeavePage.ts) checks the field shows the value and retries the option click up to 3 times, printing "Dropdown: click on ... did not register, retrying". After every pick, in choose() and the Manager and Head pickers, closeSelectList (tests/support/antSelect.ts) waits 2 s for the list to close, presses Escape once if it is still open, then fails if it stays.
- Dialog buttons: "Cancel" and "Submit Request". Always click "Submit Request".
- Cancel on a filled Request Leave dialog opens a "Discard your changes?" confirm (Keep editing / Discard, "Nothing has been saved yet."). Probes never click in it; they close the dialog by reloading /leave.
- Dropdown probe (tests/probes/dropdown-probe.spec.ts, read only, 27 Nov 2026): 20 rounds, 40 picks, 0 retries.
- Date picker: click the date field to open a calendar with month and year dropdowns, previous and next arrows, and a "Today" link. It opens in AD mode (labelled "Anno Domini"). The "BS" toggle switches to Nepali dates, so never click it. Do not use the month and year dropdowns: click the next arrow until the month shows, then click the day. A chosen date shows like "Dec 3, 2026" plus the Nepali date.
- Success message after submitting: a green toast at the top right, "Leave request created successfully", gone after a few seconds.
- A second request on a date and period that already has an Approved request does not show the success toast and is not created (seen 26 Nov 2026, Dec 9 AM; the error text was not captured). The test now prints any error or validation text when the success toast does not appear.
- Team Requests tab: search box "Search by employee, type, or reason..." (matches the reason, so use it to find the test's request) and a "Filter by status" dropdown. Table columns: Employee, Leave Type, Start Date, End Date, Duration, Reason (shown shortened), Status, Actions.
- A half day in the Morning shows as "0.5 (AM)" in the Duration column. The Reason column truncates long text.
- Actions on a Pending row: "Approve", "Reject", "Refer to HR".
- Reject opens a dialog "Reject leave request" with an optional "Reason (optional)" box and buttons "Cancel" and "Reject". The employee sees that reason in their email and notification. Tests leave it empty.
- Refer to HR opens a dialog "Refer to HR" with the body "HR will be notified and will approve or reject this request. You will no longer decide it.", an optional "Note for HR (optional)" box and buttons "Cancel" and "Refer to HR". Tests leave the note empty and click "Refer to HR" only when this exact dialog appears.
- Status badges: "Pending", "Pending With HR" (after Refer to HR), "Approved", "Cancelled", and "Approved" or "Rejected" with the approver below it ("by Supervisor", "by Head", "by Test", "by Owner").
- Employee can cancel a request before anyone approves it, with the "Cancel" action on the row in My Requests. It opens a dialog "Cancel Leave Request" with buttons "Cancel" and "Yes, Cancel". After "Yes, Cancel" the toast says "Leave request cancelled" and the row status becomes "Cancelled".
- Approvals page (/approvals?tab=inbox) has tabs "Inbox" and "My requests". Empty message: "Nothing is waiting on you." KNOWN BUG BUG-001: the Supervisor's Inbox stayed empty while a request was waiting. Do not rely on the Approvals page to find or action requests.
- Notifications: bell icon with an unread badge. The panel has the title "Notifications", a "Mark all read" link and a "View all notifications" link. Items look like "New Leave Request" / "Employee has submitted a Annual leave leave req..." with a time such as "a few seconds ago". Older notifications of the same kind exist, so compare counts or timestamps. Never click "Mark all read". The bell panel holds only the latest 10. "View all notifications" (a click handler, not a link) opens /notifications: "N total notifications", 20 per page with a pager, each item with a category tag, a title heading, the text, the time, "Mark read" and "Delete" (never clicked). While it loads it shows "0 total notifications" under a spinner (probe 30 Nov 2026).
- Notifications carry the leave date as YYYY-MM-DD, for example "from 2026-12-15 to 2026-12-15". D2 checks that one of HR Admin's first 3 notifications mentions the run's date; E checks the same for the Owner.
- Notifications stay after their request is cancelled. The date check can therefore match an older run on the same date (seen in E: the cancelled Dec 15 run's notification was still second in the Owner's list). Check the time ("a few seconds ago") when reading the output.
- The employee gets a notification after approve: "Leave Request Approved" / "Your Annual leave request from <date> to <date> has been approved." After reject: "Leave Request Rejected" / "Your leave request has been rejected." (seen in older notifications).
- After Refer to HR: "Leave Request Referred to HR" / "<approver> referred Employee's Annual leave leave request (<date> to <date>) to HR for a decision."
- Weekends / holidays counted? <check>

## Confirmed UI facts (automated Scenarios A, B, C, D1, D2 and E, 26 Nov 2026)
- Login: /auth/login, "Email & Password" tab, placeholders "name@company.com" and "Enter your password", button "Sign In". Success lands on /platform.
- Exit from impersonation lands on /platform or /auth/select-tenant.
- Department "Engineering": head = Head; members Approval Flow (employee record named "Employee"), Supervisor, Head.
- Owner: /leave is "Leave Management" with tabs All Requests, Team Requests, Manage Quotas. Sees the request under All Requests with Approve and Reject while pending. Got NO notification in A/B and C; was notified in D1 and D2 (BUG-002). When the Owner is the approver (E), gets "New Leave Request" and approves from All Requests. After an HR approval, the Owner's row shows "Cancel leave".
- HR Admin (Test): BY DESIGN sees the request under All Requests with Approve and Reject, like the Owner, and gets NO notification when someone else on the reporting line is the approver (confirmed in C). A referred request (D1) and a request routed straight to HR (D2) are on All Requests, not Team Requests. When HR is the approver it gets "New Leave Request" (D2) or "Leave Request Referred to HR" (D1). Without the HR Admin role, Test lands on /onboarding (E).
- Head: BY DESIGN sees Engineering's requests in Team Requests and can Approve, Reject and Refer to HR. With no manager on the contract, Head gets "New Leave Request" and approves or refers. After referral, Head's row shows "Pending With HR" with no buttons. With Engineering's head removed, Head has no Team Requests tab and gets no notification (D2, E).
- Supervisor: with no manager on the contract, does not see the request on Team Requests and gets no notification (C, D2, E).
- Request Leave dialog: "+ Request Leave" button. Half day adds a required "Half Day Period" (Morning / Afternoon) and one "Date" field.
- Date picker: "BS" toggle (never click), "Anno Domini" label, next arrow named "right", day buttons named like "December 3, 2026".
- Request list: a Morning half day shows "0.5 (AM)". The Reason column truncates long text.
- Statuses: Pending, Pending With HR, Approved, Cancelled, "Approved by Supervisor", "Approved by Head", "Approved by Test", "Approved by Owner", "Rejected by Supervisor".
- Cancel: dialog "Cancel Leave Request" with "Cancel" and "Yes, Cancel". Toast "Leave request cancelled". Cancelled requests did not reduce the balance.
- Reject: dialog "Reject leave request" with an optional "Reason (optional)" box and buttons "Cancel" and "Reject". Tests leave the reason empty.
- Refer to HR: dialog "Refer to HR" with an optional "Note for HR (optional)" box and buttons "Cancel" and "Refer to HR". No success message was seen after confirming. Tests leave the note empty.
- Notifications: the responsible approver (Supervisor in A/B, Head in C and D1, HR Admin in D2, Owner in E) gets "New Leave Request". After referral, HR Admin gets "Leave Request Referred to HR". The Owner was also notified in D1 and D2 (BUG-002). The employee gets "Leave Request Approved ... has been approved".

## Leave balances
- Balance shown = Earned - Used - Pending. Balances are accrual based. The card also shows "N pending" when requests are pending.
- Approval Flow, as of 26 Nov 2026 after a top-up by hand and Scenario E: Annual leave 20.7 days left (21.2 before E).
- 25 Nov 2026: Annual leave was 3.2 days when nothing was pending (Earned 4.2, Alloc 50, Used 1). It showed 2.2 left with 1 pending full-day request. Sick Leave 0.7, Unpaid leave 0.7.
- 26 Nov 2026: five half days of Annual leave were approved by automated runs: Scenario A (AT-261126063915, Dec 3, 2026), Scenario C (AT-261126080836, Dec 9, 2026), Scenario D1 (AT-261126105129, Dec 10, 2026), Scenario D2 (AT-261126110145, Dec 14, 2026) and Scenario E (AT-261126112428, Dec 15, 2026).
- Use Annual leave with Duration "Half day" (0.5) for approve scenarios, to save balance. Full day is fine for reject and cancel runs.
- Balance floor: tests read and print the balance first and stop with a clear message if it is under 1.5 days, so at least 1.0 is left after a half day is approved.
- Approved leave cannot be cancelled by the employee and uses up balance, so keep approve runs few. Cancelled requests did not reduce the balance (3.2 before each of several cancelled runs). A rejected request does NOT reduce the balance (2.7 before and after the Scenario B rejection, 26 Nov 2026).
- Someone must top up the employee's balance by hand when it runs low: <how>

## What every scenario must verify
1. Employee applies (Annual leave, Half day, working day at least 3 working days ahead, unique timestamped reason) and sees the toast "Leave request created successfully".
2. The responsible approver gets a "New Leave Request" notification (the bell count goes up). The Admin/Owner and HR Admin do NOT when someone else on the reporting line is the approver.
3. The responsible approver finds the request by searching the unique reason: on Leave > Team Requests for Supervisor and Head, on All Requests for HR Admin and Owner.
4. Known bug check: the request should also be in the approver's Approvals Inbox. Put this in a SEPARATE test marked as an expected failure (test.fail) with the note BUG-001, so it does not block the rest.
5. Roles in the "Must NOT see it" column get no notification and cannot find the request (search by the unique reason).
6. The approver clicks Approve; or Reject and then "Reject" in the "Reject leave request" dialog with the optional reason left empty; or Refer to HR and then "Refer to HR" in the "Refer to HR" dialog with the optional note left empty.
7. The employee gets a notification: "Leave Request Approved" / "Your Annual leave request from <date> to <date> has been approved." (approve), "Leave Request Rejected" (reject).
8. The employee's request status updates to "Approved" or "Rejected" (with "by Supervisor", "by Head", "by Test" or "by Owner").
9. After the decision, the request is no longer Pending. Whether it also disappears for the Admin/Owner: <check>
10. Balance: after an approval the Annual balance drops by exactly 0.5; after a rejection it is unchanged. At the end of the run (z-final) it equals the plan's start balance minus 0.5 per request this run actually got approved (not a fixed 2.5), and no request from this run is still Pending.

## How a check reports
- Notification baseline: before the submit, every user whose notifications are checked gets a snapshot of the full /notifications list (every page, count checked against "N total"), so the bell's 10-item limit cannot hide items. Only items newer than it count (newSince in tests/pages/NotificationsPanel.ts, unit check tests/support/notifications.spec.ts), because notifications carry only the leave date and dates get reused across runs. A "must be notified" check polls 15 s for the exact title plus the date; a "must not be notified" check reads 3 times, 1.5 s apart, and fails on any new leave item.
- Must not see: before asserting a row is absent, the table must show its Status header and no loading spinner on 3 polls in a row; then the row must stay absent for 3 s. A missing tab counts as "cannot see" only after the default tab's table has loaded. Any timeout fails the test.
- Hard assertion: a confirmed requirement. A failure is a requirement mismatch.
- Known bug (knownBug in tests/support/verdicts.ts): a soft check tagged with the bug ID. While the bug is present it passes and adds a "BUG-00x still present" annotation. When the bug is gone it fails with "BUG-00x appears fixed", so the check and Known issues get updated.
- Owner in A and B: a hard "not notified" check, like C. The Owner has never been notified while the Supervisor is the approver, so a notification there fails the test (it would be BUG-002 spreading).
- OPEN QUESTION (openQuestion in tests/support/verdicts.ts): print and annotate only, never fails. Waits for the lead's answer.

## Scenarios (build and stabilise in this order)
A. Supervisor available -> approve (automated, passed 26 Nov 2026)
B. Supervisor available -> reject (automated, passed 26 Nov 2026)
C. No manager on the contract -> Dept Head approves (automated, passed 26 Nov 2026)
D1. No manager on the contract -> Head refers to HR -> HR Admin approves (automated, passed 26 Nov 2026)
D2. No manager on the contract and no Engineering head -> HR Admin approves (automated, passed 26 Nov 2026)
E. No manager, no Engineering head, Test without HR Admin role -> Admin/Owner approves (automated, passed 26 Nov 2026)

## Still open
- Weekends / holidays: are they counted in the leave duration?
- Balance top-up: who tops up the employee's balance, and how.
- The error text shown when a request overlaps an Approved one.
- OPEN QUESTION: Owner sees "Cancel leave" on an Approved request (D1, D2). Is an admin allowed to cancel approved leave? Asking the lead. Tests never click it.
- OPEN QUESTION: in A, the Head sees Approve, Reject and Refer to HR on Team Requests while the Supervisor is the approver. May the Head act on it?
- OPEN QUESTION: in A, HR Admin sees Approve and Reject on All Requests while the Supervisor is the approver. May HR Admin act on it? Seeing the row stays a hard check.
- OPEN QUESTION: in D1 and D2, HR Admin does not see the request on Team Requests, only on All Requests. Intended?
- OPEN QUESTION: in the Nov 27 runs the ERP accepted and approved leave on Dec 25 (Christmas, a Nepal public holiday) and charged 0.5 days. Is the holiday calendar missing it, or does leave not check holidays?
- Can the employee cancel a "Pending With HR" request? Cleanup prints the row when it is not plain "Pending", so a left request shows in the output.
- Is the "Note for HR" text shown to HR or the employee anywhere?
- OPEN QUESTION: is /onboarding the intended landing page for a tenant user with no role, or should the ERP block "Login as user" for them?

## Test rules
- STANDING RULE (27 Nov 2026): never run anything that creates or approves leave (npm run test:leave, scenario specs, BUG-001, probes that submit) without asking the user first and saying how much balance it will use. Read-only checks (npm run test:leave:plan, read-only probes), type-checks, unit checks and test lists need no ask.
- Use a unique reason per run, e.g. "Auto test <timestamp>", and find the request by that text.
- Date rule (27 Nov 2026): working days are Sunday to Friday (Saturday off), and a leave date is at least 3 working days after today (policy POL-HR-002 2.8). The old "Monday to Thursday, at least 7 days ahead" rule was only our own buffer. Probe (tests/probes/date-probe.spec.ts, 27 Nov): the ERP accepted a date 3 working days ahead (Dec 1) and a Sunday (Dec 6, counted 0.5). Saturdays, shorter notice and past dates were not probed.
- Two half-day slots per date: the ERP accepted a Morning ("0.5 (AM)") and an Afternoon ("0.5 (PM)") request on the same date (Dec 16, probe, both cancelled). The free-date preflight counts each Morning and Afternoon slot separately and treats Pending and Approved requests as taken.
- Dates must fall on or before Approval Flow's contract end date. The preflight prints how many free slots are left and fails with "Extend Approval Flow's contract" when there are not enough.
- Dates are picked per run by the leave-plan preflight (tests/support/slots.ts), never by hand. LEAVE_DAY_OFFSET is gone.
- D2 and E (DATE_ONLY_SLOTS) each get a day of their own: no other spec in the run uses either half, and no older Pending or Approved request holds the other half. Their notification checks can only match the date, because notifications carry no AT- reason and no Morning/Afternoon. Every row action is keyed by the exact AT- reason; Team and All Requests peeks fail if more than one row matches.
- Scenario C opt-in peek-only mode: C_PEEK_ONLY=1 stops after the four visibility checks and cancels the request, so no balance is spent. Default is a full run with Head approving.
- Clean up after each run: cancel the test's own request if it is still pending, and restore any "unavailable" status.
- Use getByRole / getByLabel locators, page objects, and no fixed waits.
- For checks that something is absent, wait a few seconds first (expect.poll) so a slow notification cannot cause a false pass.
- Any dialog other than the known ones (Cancel Leave Request, Reject leave request, Refer to HR): screenshot, print its title, fields and buttons, click nothing, stop.
- Save traces and screenshots on failure.

## Known issues
- BUG-001: the approver's Approvals Inbox is empty although a New Leave Request notification and a pending request exist. Supervisor (A, separate BUG-001 test) and Head (C: "Nothing is waiting on you." while the request is Pending in Head's Team Requests). C checks it as a knownBug. See the bug report doc "EK ERP leave approval - bug reports".
- BUG-002: the Owner is notified while someone is on the reporting line. Seen on a referral (D1: "Leave Request Referred to HR", also in older referrals) and on a new request (D2: "New Leave Request" while HR Admin is the approver), 26 Nov 2026. Bug, being logged. D1 and D2 check it as a knownBug after approval; A and B annotate it if it ever shows there (HR Admin in A and B is a hard "not notified").
- Not yet logged: Head's "Pending Requests" stat card shows 0 while Head's Team Requests tab lists a Pending row.

## Playwright config requirements
- One worker, tests run in order, Chrome only (the flow shares the same users, so parallel runs collide).
- trace: retain-on-failure and screenshot: only-on-failure.
- Load .env with dotenv and set baseURL from BASE_URL.
- Type-check with "npx --no-install tsc --noEmit" only (typescript is a devDependency, tsconfig.json covers *.ts and tests/). Never plain "npx tsc": without a local install it fetched an unrelated npm package called tsc.

## Full run ("npm run test:leave")
- Projects in playwright.config.ts: leave-plan (read only) -> leave-baseline (setup) -> leave-flow -> leave-restore (teardown). "chromium" holds everything else (probes, unit checks) and ignores the flow files.
- Why projects and not config globalSetup/globalTeardown: a globalSetup fires on every run, so a probe or the guard unit check would also write to the ERP. A teardown project runs after its dependents even when they fail.
- leave-baseline: as Owner, sets Approval Flow's contract manager to Supervisor and Engineering's head to Head, then checks Test is hr_admin. If not, it stops with the Platform message and nothing else runs. It prints "Baseline: Manager = ..., Engineering head = ..., Test role = ...".
- Subset ("npm run test:leave:only -- D1 D2 E", names BUG-001 A B C D1 D2 E): scripts/leave-only.mjs greps the chosen scenarios plus z-final; plan, baseline and restore run anyway. Extra flags pass through (--max-failures=1, --list). z-final counts only approvals this run made, so a subset checks start balance minus 0.5 per approval.
- leave-flow, serial, one worker, in this order: BUG-001, A, B (baseline) -> manager none -> C, D1 -> head none -> D2 -> E -> z-final. Each spec sets its own state in beforeAll. A spec run alone still runs leave-plan and leave-baseline first, through the project dependencies.
- E sets Test's role itself: its beforeAll runs setTestRole('employee'), its afterAll setTestRole('hr_admin') (even when E fails), so the order is D2 -> employee -> E -> hr_admin -> z-final. Swap proven live (4a, 4b, see "Test role swap") and in the 30 Nov 2026 full run with E.
- z-final (tests/leave/z-final-no-pending.spec.ts): as the employee, no request stamped by this run (AT- stamp at or after LEAVE_RUN_START) may still be Pending.
- leave-restore: runs setTestRole('hr_admin') first (re-adds Test from the backup file when it has no membership), then sets the baseline again and prints "Restored: ...". It runs even when a scenario fails. "npm run test:leave:restore" runs only the restore.
- FORCE_FAIL=D1 makes D1 throw before it sends anything, to prove the restore still runs.
- leave-plan ("npm run test:leave:plan" runs only this, creates nothing): as Owner reads Approval Flow's contract end from its Active contract row; as Approval Flow reads every My Requests row and the Annual leave balance. Pending and Approved rows hold their half (AM or PM; a full-day row holds both halves of every day), Rejected and Cancelled free it. Each of BUG-001, A, B, C, D1, D2, E gets the next free slot (Morning before Afternoon) on a Sunday to Friday at least 3 working days ahead and on or before the contract end. It prints the slots and the free slots left, and stops if the balance is under 2.5 days (A, C, D1, D2, E approve up to 2.5) or the slots run out. The slots go to .auth/leave-plan.json, stamped with LEAVE_RUN_START; a spec refuses a missing plan or one from another run.
- BUG-001 runs first in leave-flow as test.fail (see Known issues). test.fail is set only after the request is visibly pending, and the request is cancelled at the end, so it uses no balance.
- Dates used by the proof runs (27 Nov 2026), all AM: Dec 17 (A approved), Dec 20 (B rejected), Dec 21 (C cancelled by cleanup), Dec 22 (D1 approved), Dec 23 (D2 approved); Dec 25 (A), 28 (B rejected), 29 (C), 30 (D1), 31 (D2); Jan 3 (A), 5 (B rejected), 6 (C), 8 (D2).
- Full run 27 Nov 2026 (leave-plan slots): Dec 1 AM (BUG-001, cancelled), Dec 1 PM (A approved), Dec 2 AM (B rejected), Dec 2 PM (C, failed before submit: dropped Leave Type click), Dec 3 PM (D1 approved), Dec 4 AM (D2 approved), E skipped (Test is hr_admin). Balance 15.7 -> 14.2.
- C alone 27 Nov 2026 (after the choose() retry fix): Dec 4 PM (C approved by Head), no dropdown retries printed. Balance 14.2 -> 13.7. Restored: Manager = Supervisor, Engineering head = Head, Test role = hr_admin.
- Dropdown probe (read only, commit fff1575) ran Fri 27 Nov 2026: 40 picks, 0 retries.
- Cost of a full run: 2.0 days while E is skipped (Test is hr_admin), 2.5 with E.
- Session: Exit from "Login as user" rotates the superadmin refresh token. Impersonation.exit saves the session back to .auth/superadmin.json, or every later browser context in the same run lands on /auth/login at Exit.

## Running from VS Code
- Open the folder from WSL: in a WSL terminal "cd ~/projects/ek-erp-tests && code .", or the WSL extension's "Open Folder in WSL". Opening \\wsl$\... from Windows VS Code runs Windows node against Linux node_modules and browsers and fails. Install "Playwright Test for VSCode" (ms-playwright.playwright) on the WSL side.
- Two configs. playwright.config.ts: projects leave-plan, leave-baseline, leave-flow, leave-restore and chromium (unit checks only). playwright.probes.config.ts: project probes (tests/probes/ only). The extension can show both; pick the config in the Testing sidebar.
- The sidebar is safe to click. Probes are not listed under playwright.config.ts, and leave-baseline plus every leave-flow spec skip with "Leave flow is off ... set ALLOW_LEAVE_RUN=1 or use npm run test:leave" unless ALLOW_LEAVE_RUN=1. A click (even "Run all") runs only leave-plan (read only), the unit checks, and leave-restore, which changes nothing when the baseline is already in place.
- npm run test:leave and npm run test:leave:only set ALLOW_LEAVE_RUN=1 themselves. To watch a scenario, run it in the VS Code terminal with a visible browser: "npm run test:leave:only -- C --headed" (any of BUG-001 A B C D1 D2 E; z-final, plan, baseline and restore come with it). The standing rule still applies: ask first and state the balance it uses.
- Never "Run all" on the probes config. Probes run one file at a time: "npm run probe:<name>". date-probe (submits leave), org-setup-live (manager and head) and test-role-live (Test's role) skip unless ALLOW_LIVE_PROBE=1, e.g. "ALLOW_LIVE_PROBE=1 npm run probe:org-setup-live".

## Test role swap (setTestRole, 30 Nov 2026)
- Platform has no role edit. A swap is: chip x "Remove from EK Demo Services" in Test's Platform > Users row, then three-dot menu > "Add to Tenant" > dialog "Assign Test to Tenant" (Tenant select #tenant_id, Role select #role_name with Owner, Admin, HR Admin, Finance, Manager, Employee, switch "Counts as staff" #is_employee, default on, note "Does not add an employee record..."), Cancel / OK. Read-only probes: tests/probes/test-membership.spec.ts, tests/probes/add-to-tenant-dialog.spec.ts.
- Users & Roles columns: User, Phone, Roles, Type, Since. Type is "Employee" or "No employee record". Test reads hr_admin / Employee; setTestRole only accepts Type "Employee" and re-adds with Counts as staff on.
- setTestRole (tests/setup/orgSetup.ts) is the only superadmin write: Test's row by exact email, the x by its label, role by exact option text (never Owner or Admin), backup to .auth/test-role-backup.json before the remove, read back from Users & Roles, add retried up to 3 times while Test is missing. Guard unit checks: wrong user, other tenant, Owner, Admin.
- Remove confirm (probe 30 Nov 2026): "Remove test@saishreechand.com.np from EK Demo Services? Their roles there are removed and their user there is set inactive. A platform admin can still open the tenant." Cancel / Remove. setTestRole clicks "Remove" only when the whole text matches exactly; any other dialog: screenshot, nothing clicked, stop. Then toast "Removed from EK Demo Services".
- Add to Tenant gotchas: the menu item's accessible name includes its icon, so it is matched by text; Tenant select is searchable, Role select is a plain list (readonly input), so only Tenant is typed into.
- 30 Nov 2026, first try: remove worked, all adds failed on the menu item locator, Test had NO membership until npm run test:leave:restore re-added it from the backup ("none -> hr_admin").
- Round trip (4a, 30 Nov 2026, passed): hr_admin -> employee -> hr_admin, Users & Roles read back hr_admin / Employee, employee / Employee, hr_admin / Employee. Test's HR > Employees record (emp 002, Active, joined November 5, 2026) unchanged after each re-add. Test also opened /leave with the HR Admin tabs after the manual swaps. "Set inactive" did not touch the employee record or HR Admin access.
- Kill test (4b, 30 Nov 2026, passed): FORCE_FAIL=after-remove stopped right after the remove, Users & Roles had 0 rows for Test, npm run test:leave:restore re-added Test as hr_admin from .auth/test-role-backup.json.
- Full runs 30 Nov 2026: (1) E skipped (before setTestRole): balance 13.7 -> 11.7, 4 approved. (2) With E: 11 passed, exit 0, 8.9 min, balance 11.7 -> 9.2 (A, C, D1, D2, E approved; B rejected; BUG-001 cancelled, expected failure). E logged "hr_admin -> employee (Type Employee)" then "employee -> hr_admin (Type Employee)"; restore found Test already hr_admin. Restored: Manager = Supervisor, Engineering head = Head, Test role = hr_admin.
