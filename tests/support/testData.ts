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
export type HalfDay = 'Morning' | 'Afternoon';
export type LeaveSlot = LeaveDate & { period: HalfDay };

/** Same format the date field shows, e.g. "Dec 2, 2026". */
export const displayDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** "2026-12-02" in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Valid leave days in order, in local time: working days (Sunday to Friday, Saturday off) from 3 working days after today.
 * Policy POL-HR-002 2.8; the ERP accepted both a 3-working-day date and a Sunday (probe, 27 Nov 2026).
 */
export function* leaveDays(today = new Date()): Generator<Date> {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let ahead = 0; ; ) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() === 6) continue; // Saturday is off
    if (++ahead >= 3) yield new Date(date);
  }
}
