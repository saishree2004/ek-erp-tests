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
 * Monday to Thursday dates at least 7 days after today, in local time.
 */
export function leaveDate(extra = 0, today = new Date()): LeaveDate {
  const raw = process.env.LEAVE_DAY_OFFSET ?? '0';
  if (!/^\d+$/.test(raw)) throw new Error(`LEAVE_DAY_OFFSET must be a whole number 0 or more, got '${raw}'`);
  let skip = Number(raw) + extra;
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
  for (;;) {
    const weekday = date.getDay(); // 1 = Monday ... 4 = Thursday
    if (weekday >= 1 && weekday <= 4 && skip-- === 0) break;
    date.setDate(date.getDate() + 1);
  }
  // Same format the date field shows, e.g. "Dec 2, 2026".
  const display = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return { date, display };
}
