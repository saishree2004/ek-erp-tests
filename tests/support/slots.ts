import { readFileSync, writeFileSync } from 'fs';
import { dayKey, displayDate, leaveDays, type HalfDay, type LeaveSlot } from './testData';

/** Every flow spec that submits a request, in run order (file-name order). E's slot is unused while E is skipped. */
export const FLOW_SLOTS = ['BUG-001', 'A', 'B', 'C', 'D1', 'D2', 'E'] as const;
export type FlowSlot = (typeof FLOW_SLOTS)[number];

/** Up to five half days are approved per run (A, C, D1, D2, E). */
export const MIN_ANNUAL_BALANCE = 2.5;

// English dates only: rows also show Nepali (BS) dates like "Poush 7, 2083", which must not count.
const ENGLISH_DATE =
  /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{1,2}), (\d{4})\b/g;

/** English dates in the text, in order, as local midnight. */
export function englishDates(text: string): Date[] {
  return [...text.matchAll(ENGLISH_DATE)].map((m) => {
    const d = new Date(`${m[1]} ${m[2]}, ${m[3]}`);
    if (Number.isNaN(+d)) throw new Error(`Unreadable date "${m[0]}" in: ${text}`);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  });
}

/**
 * Half-day slots ("2026-12-22 AM") held by My Requests rows that are Pending (also "Pending With HR") or Approved.
 * Rejected and Cancelled rows free their slot. A row without "0.5 (AM)" or "0.5 (PM)" holds both halves of every day.
 */
export function takenSlots(rows: string[]): Set<string> {
  const taken = new Set<string>();
  for (const row of rows) {
    if (!/\b(Pending|Approved)\b/.test(row)) continue;
    const [start, end] = englishDates(row);
    if (!start || !end) throw new Error(`Cannot read the dates of a Pending or Approved request: ${row}`);
    const half = row.match(/\b0\.5 \((AM|PM)\)/);
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      for (const p of half ? [half[1]] : ['AM', 'PM']) taken.add(`${dayKey(d)} ${p}`);
    }
  }
  return taken;
}

export type Allocation = { slots: Record<string, LeaveSlot>; remaining: number };

/** The next free half-day slots (Morning before Afternoon) on valid leave days up to the contract end, one per name. */
export function allocateSlots(names: readonly string[], taken: Set<string>, contractEnd: Date, today = new Date()): Allocation {
  const free: LeaveSlot[] = [];
  for (const date of leaveDays(today)) {
    if (date > contractEnd) break;
    for (const [p, period] of [['AM', 'Morning'], ['PM', 'Afternoon']] as [string, HalfDay][]) {
      if (!taken.has(`${dayKey(date)} ${p}`)) free.push({ date, display: displayDate(date), period });
    }
  }
  if (free.length < names.length) {
    throw new Error(
      `Only ${free.length} free half-day slots up to Approval Flow's contract end (${displayDate(contractEnd)}), the flow needs ${names.length}. Extend Approval Flow's contract.`,
    );
  }
  return { slots: Object.fromEntries(names.map((n, i) => [n, free[i]])), remaining: free.length - names.length };
}

// Gitignored. Written by the leave-plan project, read by the flow specs of the same run only.
const PLAN_FILE = '.auth/leave-plan.json';

export function savePlan(allocation: Allocation): void {
  writeFileSync(PLAN_FILE, JSON.stringify({ runStart: process.env.LEAVE_RUN_START, ...allocation }, null, 2));
}

/** The slot leave-plan picked for this spec in this run. Refuses a missing plan or one from another run. */
export function planSlot(name: FlowSlot): LeaveSlot {
  let plan: { runStart?: string; slots?: Record<string, { date: string; display: string; period: HalfDay }> };
  try {
    plan = JSON.parse(readFileSync(PLAN_FILE, 'utf8'));
  } catch {
    throw new Error('No leave plan found. Run the flow with "npm run test:leave": its leave-plan step picks the dates.');
  }
  if (plan.runStart !== process.env.LEAVE_RUN_START) {
    throw new Error(`The leave plan is from another run (${plan.runStart}). Run with "npm run test:leave" so leave-plan picks fresh dates.`);
  }
  const slot = plan.slots?.[name];
  if (!slot) throw new Error(`The leave plan has no slot for ${name}.`);
  return { date: new Date(slot.date), display: slot.display, period: slot.period };
}
