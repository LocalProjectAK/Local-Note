export type CalendarInsertMode = 'date' | 'checklist';
export type CalendarDateFormat = 'friendly' | 'iso';

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTH_FULL_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export interface CalendarCell {
  year: number;
  month: number; // 0-indexed (0..11)
  day: number; // 1..31
  inCurrentMonth: boolean;
  iso: string;
}

export function formatFriendlyDate(date: Date): string {
  const month = MONTH_SHORT_NAMES[date.getMonth()];
  const day = date.getDate();
  const year = date.getFullYear();
  return `${month} ${day}, ${year}`;
}

export function formatIsoDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatCalendarDate(
  date: Date,
  format: CalendarDateFormat,
): string {
  return format === 'iso' ? formatIsoDate(date) : formatFriendlyDate(date);
}

export function formatMonthYearTitle(year: number, monthIndex: number): string {
  const normalizedMonth = ((monthIndex % 12) + 12) % 12;
  return `${MONTH_FULL_NAMES[normalizedMonth]} ${year}`;
}

export function stepCalendarMonth(
  year: number,
  monthIndex: number,
  delta: -1 | 1,
): {year: number; month: number} {
  const next = new Date(year, monthIndex + delta, 1);
  return {
    year: next.getFullYear(),
    month: next.getMonth(),
  };
}

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startWeekday = firstOfMonth.getDay(); // 0 (Sun) .. 6 (Sat)
  const cells: CalendarCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dayOffset = i - startWeekday + 1;
    const cellDate = new Date(year, monthIndex, dayOffset);
    cells.push({
      year: cellDate.getFullYear(),
      month: cellDate.getMonth(),
      day: cellDate.getDate(),
      inCurrentMonth:
        cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex,
      iso: formatIsoDate(cellDate),
    });
  }

  return cells;
}
