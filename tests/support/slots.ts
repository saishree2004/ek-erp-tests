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

/**
 * Specs whose notification check can only match the leave date (notifications carry no AT- reason and no Morning/Afternoon).
 * Each gets a day no other spec in the run uses, so a date match points at that spec's request.
 */
export const DATE_ONLY_SLOTS: readonly string[] = ['D2', 'E'];

export type Allocation = { slots: Record<string, LeaveSlot>; remaining: number };

/**
 * The next free half-day slots (Morning before Afternoon) on valid leave days up to the contract end, one per name.
 * A name in `exclusive` gets a day of its own: no other name is given either half of it, and no older Pending or Approved
 * request holds the other half (its notifications would name the same date).
 */
export function allocateSlots(
  names: readonly string[],
  taken: Set<string>,
  contractEnd: Date,
  today = new Date(),
  exclusive: readonly string[] = DATE_ONLY_SLOTS,
): Allocation {
  const free: LeaveSlot[] = [];
  for (const date of leaveDays(today)) {
    if (date > contractEnd) break;
    for (const [p, period] of [['AM', 'Morning'], ['PM', 'Afternoon']] as [string, HalfDay][]) {
      if (!taken.has(`${dayKey(date)} ${p}`)) free.push({ date, display: displayDate(date), period });
    }
  }
  const tooFew = (n: number) =>
    new Error(
      `Only ${n} free half-day slots up to Approval Flow's contract end (${displayDate(contractEnd)}), the flow needs ${names.length}. Extend Approval Flow's contract.`,
    );
  if (free.length < names.length) throw tooFew(free.length);

  const used = new Set<LeaveSlot>();
  const dayUsers = new Map<string, string[]>(); // day -> names given a slot on it
  const ownDays = new Set<string>(); // days held by an exclusive name
  const slots: Record<string, LeaveSlot> = {};
  for (const name of names) {
    const own = exclusive.includes(name);
    const pick = free.find((s) => {
      const day = dayKey(s.date);
      const clash = dayUsers.has(day) || taken.has(`${day} AM`) || taken.has(`${day} PM`);
      return !used.has(s) && !ownDays.has(day) && !(own && clash);
    });
    if (!pick) throw tooFew(free.filter((s) => !used.has(s) && !ownDays.has(dayKey(s.date))).length);
    const day = dayKey(pick.date);
    used.add(pick);
    dayUsers.set(day, [...(dayUsers.get(day) ?? []), name]);
    if (own) ownDays.add(day);
    slots[name] = pick;
  }
  const remaining = free.filter((s) => !used.has(s) && !ownDays.has(dayKey(s.date))).length;
  return { slots, remaining };
}

// Gitignored. Written by the leave-plan project, read by the flow specs of the same run only.
const PLAN_FILE = '.auth/leave-plan.json';

export function savePlan(allocation: Allocation, balance: number): void {
  writeFileSync(PLAN_FILE, JSON.stringify({ runStart: process.env.LEAVE_RUN_START, balance, ...allocation }, null, 2));
}

type SavedPlan = { runStart?: string; balance?: number; slots?: Record<string, { date: string; display: string; period: HalfDay }> };

/** This run's plan. Refuses a missing plan or one from another run. */
function readPlan(): SavedPlan {
  let plan: SavedPlan;
  try {
    plan = JSON.parse(readFileSync(PLAN_FILE, 'utf8'));
  } catch {
    throw new Error('No leave plan found. Run the flow with "npm run test:leave": its leave-plan step picks the dates.');
  }
  if (plan.runStart !== process.env.LEAVE_RUN_START) {
    throw new Error(`The leave plan is from another run (${plan.runStart}). Run with "npm run test:leave" so leave-plan picks fresh dates.`);
  }
  return plan;
}

/** The slot leave-plan picked for this spec in this run. */
export function planSlot(name: FlowSlot): LeaveSlot {
  const slot = readPlan().slots?.[name];
  if (!slot) throw new Error(`The leave plan has no slot for ${name}.`);
  return { date: new Date(slot.date), display: slot.display, period: slot.period };
}

/** The Annual leave balance leave-plan read at the start of this run. */
export function planBalance(): number {
  const { balance } = readPlan();
  if (typeof balance !== 'number' || !Number.isFinite(balance)) throw new Error('The leave plan has no balance. Rerun with "npm run test:leave".');
  return balance;
}
