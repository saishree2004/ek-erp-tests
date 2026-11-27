export const USERS = {
  owner: { name: 'Owner', email: 'owner@saishreechand.com.np' },
  head: { name: 'Head', email: 'depthead@saishreechand.com.np' },
  supervisor: { name: 'Supervisor', email: 'supervisor@saishreechand.com.np' },
  hrAdmin: { name: 'Test (HR admin)', email: 'test@saishreechand.com.np' },
  employee: { name: 'Approval Flow', email: 'approvalflow@saishreechand.com.np' },
} as const;

export type TestUser = (typeof USERS)[keyof typeof USERS];

/** Only reasons in this shape were created by these tests. */
export const TEST_REASON = /^AT-\d{12}$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** "AT-yyMMddHHmmss" in local time, e.g. AT-261125143005. */
export function uniqueReason(now = new Date()): string {
  return `AT-${pad(now.getFullYear() % 100)}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export type LeaveDate = { date: Date; display: string };

/**
 * The valid day at position LEAVE_DAY_OFFSET + extra (counting from 0) among
 * working days (Sunday to Friday, Saturday off) at least 3 working days after today, in local time.
 * Policy POL-HR-002 2.8; the ERP accepted both a 3-working-day date and a Sunday (probe, 27 Nov 2026).
 */
export function leaveDate(extra = 0, today = new Date()): LeaveDate {
  const raw = process.env.LEAVE_DAY_OFFSET ?? '0';
  if (!/^\d+$/.test(raw)) throw new Error(`LEAVE_DAY_OFFSET must be a whole number 0 or more, got '${raw}'`);
  let skip = Number(raw) + extra;
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let ahead = 0; ; ) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() === 6) continue; // Saturday is off
    if (++ahead >= 3 && skip-- === 0) break;
  }
  // Same format the date field shows, e.g. "Dec 2, 2026".
  const display = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return { date, display };
}
