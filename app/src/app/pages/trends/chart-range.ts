import { formatDate } from '@angular/common';
import { addDays, daysBetween } from '../log/days';

export const CHART_RANGES = ['1W', '1M', '3M', '6M', '1Y', 'All'] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

/** For a screen reader, which would spell out "1W" */
export const RANGE_NAMES: Record<ChartRange, string> = {
  '1W': '1 week',
  '1M': '1 month',
  '3M': '3 months',
  '6M': '6 months',
  '1Y': '1 year',
  All: 'Everything',
};

const MONTHS: Partial<Record<ChartRange, number>> = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };

/** The first day of a range that ends on `to`; null for everything */
export function rangeStart(range: ChartRange, to: string): string | null {
  if (range === '1W') return addDays(to, -6);
  const months = MONTHS[range];
  return months ? monthsBefore(to, months) : null;
}

/** The same day of an earlier month, or that month's last day when it is shorter */
function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(year, month - months, 0).getDate();
  const start = new Date(year, month - 1 - months, Math.min(day, lastDay));
  return formatDate(start, 'yyyy-MM-dd', 'en-US');
}

/** The days a range has, of those in date order up to its last day; null when there are none */
export function daysInRange<Day extends { date: string }>(range: ChartRange, days: readonly Day[]) {
  if (!days.length) return null;
  const to = days[days.length - 1].date;
  const from = rangeStart(range, to) ?? days[0].date;
  return { from, to, days: days.filter(({ date }) => date >= from) };
}

// (draft — Ivan to confirm)
const MAX_TICKS = 5;
/** Up to about three months the ticks are days, from then on the starts of months (draft — Ivan to confirm) */
const MAX_DAYS_WITH_DAY_TICKS = 92;

/** Where a chart's date axis has its labels, in date order: at most five */
export function dateTicks(from: string, to: string): { date: string; label: string }[] {
  const span = daysBetween(from, to);
  const byDay = span <= MAX_DAYS_WITH_DAY_TICKS;
  const dates = Array.from({ length: span + 1 }, (_, i) => addDays(from, i)).filter(
    (date) => byDay || date.endsWith('-01'),
  );
  const step = byDay ? Math.max(1, Math.ceil(span / (MAX_TICKS - 1))) : Math.ceil(dates.length / MAX_TICKS);
  // The year only where the same month can come twice
  const format = byDay ? 'd MMM' : dates.length > 12 ? 'MMM y' : 'MMM';
  // Counted back from the last one, the newest being of most interest
  return dates
    .filter((_, i) => (dates.length - 1 - i) % step === 0)
    .map((date) => ({ date, label: formatDate(date, format, 'en-US') }));
}
