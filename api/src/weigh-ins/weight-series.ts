import { BadRequestException } from '@nestjs/common';
import { addDays, daysBetween, type CalendarDate } from '../expenditure/day';
import { trendWeight } from '../expenditure/trend-weight';
import type { WeighIn } from './weigh-in.entity';

// The days one series can cover, about twenty years
// (draft — Ivan to confirm)
const MAX_SERIES_DAYS = 7320;

export interface WeightSeriesRow {
  date: CalendarDate;
  scaleWeightKg: number | null;
  /** As the engine gives it, not rounded (draft — Ivan to confirm) */
  trendWeightKg: number | null;
}

/**
 * Scale weight and trend weight for every day from `from` to `to`. A bound
 * left out is the first or the last weigh-in given, as the API doesn't know
 * the user's today (draft — Ivan to confirm).
 *
 * A range of more than MAX_SERIES_DAYS is refused when `from` is given. When it
 * is left out, the series starts later instead: "everything" keeps working for
 * a longer history, and always has its latest days
 * (draft — Ivan to confirm).
 *
 * The weigh-ins go in date order and include those before `from`: the trend
 * on the first day of the range depends on them.
 */
export function weightSeries(
  weighIns: readonly Pick<WeighIn, 'date' | 'weightKg'>[],
  range: { from?: CalendarDate; to?: CalendarDate },
): WeightSeriesRow[] {
  const first = range.from ?? weighIns.at(0)?.date;
  const to = range.to ?? weighIns.at(-1)?.date;
  if (first === undefined || to === undefined || first > to) return [];

  const days = daysBetween(first, to) + 1;
  if (range.from !== undefined && days > MAX_SERIES_DAYS) {
    throw new BadRequestException(
      `A weight series covers at most ${MAX_SERIES_DAYS} days; ${first} to ${to} is ${days}`,
    );
  }
  const from =
    days > MAX_SERIES_DAYS ? addDays(to, 1 - MAX_SERIES_DAYS) : first;

  const kgByDate = new Map(weighIns.map((w) => [w.date, w.weightKg]));
  const inRange = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
    const date = addDays(from, i);
    return { date, scaleWeightKg: kgByDate.get(date) ?? null };
  });
  const before = weighIns
    .filter((w) => w.date < from)
    .map((w) => ({ date: w.date, scaleWeightKg: w.weightKg }));

  const trend = trendWeight([...before, ...inRange]);
  return inRange.map((day, i) => ({
    ...day,
    trendWeightKg: trend[before.length + i],
  }));
}
