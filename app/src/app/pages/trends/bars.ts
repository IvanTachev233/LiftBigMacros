import { formatDate } from '@angular/common';
import { IntakeDay } from '../../core/nutrition.service';
import { addDays, daysBetween } from '../log/days';
import { ChartRange, rangeStart } from './chart-range';

// Bars over a range, and which days an average counts (docs/spec.md, "Usable days")

export interface Bar {
  from: string;
  to: string;
  label: string;
}

export interface Bars {
  /** What each bar stands for; more than a day is an average */
  unit: 'day' | 'week' | 'month';
  bars: Bar[];
}

const MAX_DAY_BARS = 31;
const MAX_DAYS_IN_WEEK_BARS = 190;

const label = (date: string, format: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return formatDate(new Date(year, month - 1, day), format, 'en-US');
};
const nextMonth = (date: string) => {
  const [year, month] = date.split('-').map(Number);
  return formatDate(new Date(year, month, 1), 'yyyy-MM-dd', 'en-US');
};

/** By day up to a month, by week up to about six months, then by month (Ivan's design, 2026-12-26) */
export function barsOf(from: string, to: string): Bars {
  const days = daysBetween(from, to) + 1;
  if (days <= MAX_DAY_BARS) {
    const format = days <= 7 ? 'EEE' : 'd MMM';
    const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
    return { unit: 'day', bars: dates.map((date) => ({ from: date, to: date, label: label(date, format) })) };
  }
  const bars: Bar[] = [];
  if (days <= MAX_DAYS_IN_WEEK_BARS) {
    // Counted back from the last day, so the first week can be a short one
    for (let end = to; end >= from; end = addDays(end, -7)) {
      const start = addDays(end, -6);
      const first = start < from ? from : start;
      bars.unshift({ from: first, to: end, label: label(first, 'd MMM') });
    }
    return { unit: 'week', bars };
  }
  const format = from.slice(0, 4) === to.slice(0, 4) ? 'MMM' : 'MMM yy';
  for (let start = from; start <= to; start = nextMonth(start)) {
    const end = addDays(nextMonth(start), -1);
    bars.push({ from: start, to: end > to ? to : end, label: label(start, format) });
  }
  return { unit: 'month', bars };
}

/** Today is never counted until it is over, nor a day partly logged or without calories */
export const isUsable = ({ date, partlyLogged, kcal }: IntakeDay, today: string) =>
  date < today && !partlyLogged && kcal > 0;

/** Null for no values at all */
export function averageOf(values: readonly (number | null | undefined)[]): number | null {
  const known = values.filter((value): value is number => typeof value === 'number');
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
}

/** The days the averages of a range are over: as many as it has, and ending yesterday. Null before the first is over */
export function averagedDays(range: ChartRange, first: string, today: string) {
  const to = addDays(today, -1);
  const from = rangeStart(range, to) ?? first;
  return from > to ? null : { from, to };
}

/** The height of each bar: the day itself as it is, or the average of a longer one's usable days */
export function barValues<Day extends { date: string }>(
  { unit, bars }: Bars,
  days: readonly Day[],
  value: (day: Day) => number | null,
  counts: (day: Day) => boolean,
): (number | null)[] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  if (unit === 'day') {
    return bars.map(({ from }) => {
      const day = byDate.get(from);
      return day ? value(day) : null;
    });
  }
  const counted = days.filter(counts);
  return bars.map(({ from, to }) => averageOf(counted.filter(({ date }) => date >= from && date <= to).map(value)));
}
