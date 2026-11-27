import { test, expect } from '@playwright/test';
import { allocateSlots, englishDates, takenSlots } from './slots';

// Unit check, no browser. Row texts copied from real My Requests rows (27 Nov 2026).
const row = (date: string, dur: string, status: string) =>
  `Annual leave ${date}, 2026 (Poush 7, 2083) ${date}, 2026 (Poush 7, 2083) ${dur} AT-261127062416 ${status}`;
const today = new Date(2026, 10, 27); // Fri Nov 27, 2026: first valid day is Tue Dec 1

test('englishDates skips Nepali dates', () => {
  expect(englishDates(row('December 22', '0.5 (AM)', 'Pending')).map((d) => d.getDate())).toEqual([22, 22]);
});

test('takenSlots: Pending and Approved hold their half, Rejected and Cancelled free it', () => {
  const taken = takenSlots([
    row('December 22', '0.5 (AM)', 'Pending With HR'),
    row('December 23', '0.5 (PM)', 'Approved by Test'),
    row('December 24', '0.5 (AM)', 'Rejected by Supervisor'),
    row('December 25', '0.5 (AM)', 'Cancelled'),
  ]);
  expect([...taken].sort()).toEqual(['2026-12-22 AM', '2026-12-23 PM']);
});

test('takenSlots: a full-day range holds both halves of every day', () => {
  const taken = takenSlots(['Annual leave December 30, 2026 (Poush 15, 2083) January 1, 2027 (Poush 17, 2083) 3 Pending']);
  expect(taken.size).toBe(6);
  expect(taken.has('2027-01-01 PM')).toBe(true);
});

test('takenSlots: a taken row without readable dates stops the plan', () => {
  expect(() => takenSlots(['Annual leave 0.5 (AM) Pending'])).toThrow(/Cannot read the dates/);
});

test('allocateSlots: skips taken halves and Saturdays, Morning before Afternoon', () => {
  const taken = new Set(['2026-12-01 AM', '2026-12-04 AM', '2026-12-04 PM']);
  const { slots, remaining } = allocateSlots(['x', 'y', 'z', 'w', 'v'], taken, new Date(2027, 0, 31), today);
  const got = Object.values(slots).map((s) => `${s.display} ${s.period}`);
  // Dec 4 fully taken, Dec 5 is a Saturday, so Dec 6 (Sunday) is next.
  expect(got).toEqual(['Dec 1, 2026 Afternoon', 'Dec 2, 2026 Morning', 'Dec 2, 2026 Afternoon', 'Dec 3, 2026 Morning', 'Dec 3, 2026 Afternoon']);
  expect(remaining).toBeGreaterThan(0);
});

test('allocateSlots: not enough slots before the contract end asks to extend the contract', () => {
  // Dec 1 and Dec 2 give 4 slots, one taken: 3 left, 5 needed.
  expect(() => allocateSlots(['a', 'b', 'c', 'd', 'e'], new Set(['2026-12-02 PM']), new Date(2026, 11, 2), today)).toThrow(
    /Only 3 free half-day slots .*Extend Approval Flow's contract/,
  );
});
