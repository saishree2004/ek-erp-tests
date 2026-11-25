# Leave approval flow - EK ERP (dev)

## Environment (confirmed)
- Dev site: erp-dev.ekrasunya.com.np (banner: "Development environment: for testing only")
- BASE_URL, MGR_USER, MGR_PASS come from .env via dotenv. Never hardcode, print or log them. Never open .env.
- Do not use any ERP connector or MCP server. Only Playwright tests against BASE_URL.
- Login with MGR_USER / MGR_PASS lands on /platform (Platform Dashboard), shown as "Demo Superadmin, Platform Superadmin".
- Platform sidebar: Dashboard, Tenants, Users, Plans, Fiscal Years, Tax Templates, Blog Posts, Contact Submissions, Content Pages, Support, Partner Hub.
- Platform has 4 organisations, each with an "Enter" button: tenant_doc_ownership_spec, EK Demo Services, EK Demo Trading, EK ERP Demo.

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
- Tests may ONLY click "Login as user". Never click Add to Tenant, Email, Reset Password or Suspend, and never change any user's role or tenant.
- Hovering a tenant chip shows the user's role in that org, for example "EK Demo Services (hr_admin)".
- Test users (all in tenant ekdemo-services, all active):
  - Owner: owner@saishreechand.com.np (role tenant_owner) = the Admin/Owner
  - Head: depthead@saishreechand.com.np = Department Head
  - Supervisor: supervisor@saishreechand.com.np = Supervisor, and the manager of the employee below
  - Test: test@saishreechand.com.np (role hr_admin) = HR Admin
  - Approval Flow: approvalflow@saishreechand.com.np = the Employee who applies for leave (manager: Supervisor)
- Demo Superadmin, the superadmin (MGR_USER in .env), is a separate platform account with no tenants. It is NOT the Admin/Owner.
- Any other user on the Users page (for example "Testing Nepal") is not a test user. Never log in as them or change them.
- Employee's department and department head in People > Departments: <to be confirmed>
- "Login as user" opens a confirmation dialog ("Login as user?" with Cancel and a red "Login as user" button). Click the red button in the dialog.
- After confirming, the browser lands on /dashboard inside the impersonated user's org (EK Demo Services). No need to click "Enter" on /platform. The header shows the user's name and role, for example "Approval Flow, Employee".
- While impersonating, an amber banner shows at the top of every page: "Impersonating <name> (<email>) - acting as this user. Changes apply to their account." Its "Exit" button returns to the superadmin session. After Exit, wait for the superadmin header ("Platform Superadmin") before continuing.
- Employee sidebar: Dashboard, Approvals, Chat, Me (My Profile, My Contracts, Signatures, Payslips, My Leave, Calendar, and more). Never click Check in or any other action the test does not need.
- The Supervisor user's role label is "Employee". Supervisor is a manager relationship, not a separate role.
- Notifications and the Team Requests table show the requester as "Employee", while the user account is called Approval Flow. Match requests by reason text, never by name.
- Impersonation may be stored per superadmin, not per browser session. Impersonate ONE role at a time, in order, and Exit before the next one. Do not run several impersonated roles at once until this is proven safe.

## Approval chain (escalation order)
Employee applies -> Supervisor
  -> if Supervisor not available: Department Head
  -> if both not available: HR Admin
  -> if none available: Admin/Owner

"Not available" means: <how the ERP decides, e.g. inactive / out of office / delegate. Avoid "on approved leave", which is circular>
How the test sets someone unavailable: <steps>
How the test restores them afterward: <steps>

## Visibility rule
A leave request goes ONLY to the current responsible approver and the Admin/Owner.
No other role gets the notification or sees the request.

| Scenario | Responsible approver | Also sees it | Must NOT see it |
|---|---|---|---|
| A/B. Supervisor available | Supervisor | Admin/Owner | Dept Head, HR Admin |
| C. Supervisor unavailable | Dept Head | Admin/Owner | Supervisor, HR Admin |
| D. Supervisor + Dept Head unavailable | HR Admin | Admin/Owner | Supervisor, Dept Head |
| E. None of them available | Admin/Owner | (same person) | Supervisor, Dept Head, HR Admin |

Manual run of Scenario A (25 Nov 2026): Head and HR Admin (Test) saw nothing. Owner sees the request: <to be confirmed>

## Pages and UI labels (confirmed from a manual run)
- Leave page: /leave, titled "Leave Management". Reach it from the sidebar (Me > My Leave) or the dashboard Quick Action "Request Leave".
- The Leave page has tabs "My Requests" and "Team Requests" (/leave?tab=team). Approvers act on the Team Requests tab.
- Stat cards (Pending Requests, Approved This Month, Rejected) and Leave Balances cards include older requests. Never use them to decide anything.
- Leave types: Annual leave, Sick Leave, Unpaid leave.
- "Request Leave" button (top right of the Leave page) opens a dialog titled "Request Leave".
- Dialog fields: Leave Type (required dropdown, placeholder "Select leave type"), Duration (Full day / Half day / Hours, default Full day), Start Date (required), End Date (required), Reason (optional textarea, placeholder "Enter reason for leave (optional)").
- Dialog buttons: "Cancel" and "Submit Request". Always click "Submit Request".
- Date picker: click the Start Date or End Date field to open a calendar with month and year dropdowns, previous and next arrows, and a "Today" link. It opens in AD mode (labelled "Anno Domini"). The "BS" toggle switches to Nepali dates, so never click it. Click the day cell. A chosen date shows like "Nov 26, 2026" plus the Nepali date.
- Success message after submitting: a green toast at the top right, "Leave request created successfully", gone after a few seconds.
- Team Requests tab: search box "Search by employee, type, or reason..." (matches the reason, so use it to find the test's request) and a "Filter by status" dropdown. Table columns: Employee, Leave Type, Start Date, End Date, Duration, Reason (shown shortened), Status, Actions.
- Actions on a Pending row: "Approve", "Reject", "Refer to HR". Reject does NOT ask for a reason.
- Status badges: "Pending", and "Rejected" with "by Supervisor" shown below it. Approved label: <check>
- Employee can cancel a request before anyone approves it. Where and what the button is called: <check>
- Approvals page (/approvals?tab=inbox) has tabs "Inbox" and "My requests". Empty message: "Nothing is waiting on you." KNOWN BUG BUG-001: the Supervisor's Inbox stayed empty while a request was waiting. Do not rely on the Approvals page to find or action requests.
- Notifications: bell icon with an unread badge. The panel has the title "Notifications", a "Mark all read" link and a "View all notifications" link. Items look like "New Leave Request" / "Employee has submitted a Annual leave leave req..." with a time such as "a few seconds ago". Older notifications of the same kind exist, so compare counts or timestamps. Never click "Mark all read".
- The employee gets a notification after approve or reject. Its text: <check>
- Weekends / holidays counted? <check>

## Leave balances (seen 25 Nov 2026)
- Balance shown = Earned - Used - Pending. Balances are accrual based.
- Approval Flow: Annual leave 3.2 days when nothing is pending (Earned 4.2, Alloc 50, Used 1). It showed 2.2 left with 1 pending full-day request. Sick Leave 0.7, Unpaid leave 0.7.
- Use Annual leave with Duration "Half day" (0.5) for approve scenarios, to save balance. Full day is fine for reject and cancel runs.
- Tests must read the balance first and stop with a clear message if it is lower than the request.
- Approved leave cannot be cancelled and uses up balance, so keep approve runs few. Whether a rejected or cancelled request gives the balance back: <check>
- Someone must top up the employee's balance by hand when it runs low: <how>

## What every scenario must verify
1. Employee applies (Annual leave, Half day, future weekday, unique timestamped reason) and sees the toast "Leave request created successfully".
2. The responsible approver gets a "New Leave Request" notification (the bell count goes up). The Admin/Owner does too.
3. The responsible approver finds the request on Leave > Team Requests by searching the unique reason.
4. Known bug check: the request should also be in the approver's Approvals Inbox. Put this in a SEPARATE test marked as an expected failure (test.fail) with the note BUG-001, so it does not block the rest.
5. Roles in the "Must NOT see it" column get no notification and cannot find the request (search by the unique reason).
6. The approver clicks Approve or Reject (Reject asks for no reason).
7. The employee gets a notification: text <check>
8. The employee's request status updates to the Approved or Rejected label.
9. After the decision, the request is no longer Pending. Whether it also disappears for the Admin/Owner: <check>

## Scenarios (build and stabilise in this order)
A. Supervisor available -> approve
B. Supervisor available -> reject
C. Supervisor unavailable -> Dept Head
D. Supervisor and Dept Head unavailable -> HR Admin
E. None of them available -> Admin/Owner
Scenario E: is the Admin/Owner notified once or twice? <to be confirmed>

## Test rules
- Use a unique reason per run, e.g. "Auto test <timestamp>", and find the request by that text.
- Use a future weekday, moved forward each run, so a leftover request cannot block the next one.
- Clean up after each run: cancel the test's own request if it is still pending, and restore any "unavailable" status.
- Use getByRole / getByLabel locators, page objects, and no fixed waits.
- For checks that something is absent, wait a few seconds first (expect.poll) so a slow notification cannot cause a false pass.
- Save traces and screenshots on failure.

## Known issues
- BUG-001: Supervisor's Approvals Inbox is empty although a New Leave Request notification and a pending request exist. See the bug report doc "EK ERP leave approval - bug reports".

## Playwright config requirements
- One worker, tests run in order, Chromium project only (the flow shares the same users, so parallel runs collide).
- trace: retain-on-failure and screenshot: only-on-failure.
- Load .env with dotenv and set baseURL from BASE_URL.

