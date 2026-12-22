import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthGrid,
  formatCalendarDate,
  formatFriendlyDate,
  formatIsoDate,
  formatMonthYearTitle,
  isSameCalendarDay,
  stepCalendarMonth,
} from './calendarUtils';

test('date formatting renders deterministic friendly and ISO dates', () => {
  const d = new Date(2026, 11, 15); // Dec 15, 2026
  assert.equal(formatFriendlyDate(d), 'Dec 15, 2026');
  assert.equal(formatIsoDate(d), '2026-12-15');
  assert.equal(formatCalendarDate(d, 'friendly'), 'Dec 15, 2026');
  assert.equal(formatCalendarDate(d, 'iso'), '2026-12-15');
});

test('stepCalendarMonth wraps across year boundaries cleanly', () => {
  assert.deepEqual(stepCalendarMonth(2026, 0, -1), {year: 2025, month: 11});
  assert.deepEqual(stepCalendarMonth(2026, 11, 1), {year: 2027, month: 0});
  assert.equal(formatMonthYearTitle(2026, 11), 'December 2026');
});

test('buildMonthGrid produces 42 cells with accurate month boundaries and leap years', () => {
  const dec2026 = buildMonthGrid(2026, 11); // Dec 1, 2026 is Tuesday (weekday 2)
  assert.equal(dec2026.length, 42);
  assert.equal(dec2026[0].iso, '2026-11-29');
  assert.equal(dec2026[0].inCurrentMonth, false);
  assert.equal(dec2026[2].iso, '2026-12-01');
  assert.equal(dec2026[2].inCurrentMonth, true);
  assert.equal(dec2026[32].iso, '2026-12-31');
  assert.equal(dec2026[32].inCurrentMonth, true);
  assert.equal(dec2026[33].iso, '2027-01-01');
  assert.equal(dec2026[33].inCurrentMonth, false);

  const feb2024 = buildMonthGrid(2024, 1); // Leap year Feb 2024
  assert.ok(feb2024.some((c) => c.iso === '2024-02-29' && c.inCurrentMonth));
});

test('isSameCalendarDay compares year, month, and day only', () => {
  const a = new Date(2026, 11, 15, 9, 15);
  const b = new Date(2026, 11, 15, 23, 59);
  const c = new Date(2026, 11, 16, 0, 0);
  assert.equal(isSameCalendarDay(a, b), true);
  assert.equal(isSameCalendarDay(a, c), false);
});
