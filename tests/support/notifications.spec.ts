import { test, expect } from '@playwright/test';
import { newSince } from '../pages/NotificationsPanel';

// Unit check, no browser. Texts shaped like real items (30 Nov 2026 run), relative time already dropped.
const req = (d: string) => `New Leave Request | Employee has submitted a Annual leave leave request from ${d} to ${d}.`;
const ok = (d: string) => `Leave Request Approved | Your Annual leave request from ${d} to ${d} has been approved.`;
const rejected = 'Leave Request Rejected | Your leave request has been rejected.';

test('nothing new', () => {
  expect(newSince([req('2026-12-07'), ok('2026-12-06')], [req('2026-12-07'), ok('2026-12-06')])).toEqual([]);
});

test('one new item on top', () => {
  expect(newSince([ok('2026-12-06'), rejected], [ok('2026-12-07'), ok('2026-12-06'), rejected])).toEqual([ok('2026-12-07')]);
});

test('a new item identical to an old one from a reused date still counts as new', () => {
  const before = [req('2026-12-07'), req('2026-12-06'), req('2026-12-05')];
  expect(newSince(before, [req('2026-12-07'), ...before])).toEqual([req('2026-12-07')]);
});

test('the panel drops the oldest item when a new one arrives', () => {
  const before = [rejected, ok('2026-12-07'), ok('2026-12-11')];
  expect(newSince(before, [ok('2026-12-09'), rejected, ok('2026-12-07')])).toEqual([ok('2026-12-09')]);
});

test('empty baseline: everything is new', () => {
  expect(newSince([], [rejected])).toEqual([rejected]);
});

test('no line-up with the baseline throws instead of guessing', () => {
  expect(() => newSince([req('2026-12-07'), req('2026-12-06')], [ok('2026-12-09'), rejected])).toThrow(/Cannot line up/);
});
