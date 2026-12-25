import { datesIn, seriesRange } from '../common/series-range';
import type { CalendarDate } from '../expenditure/day';
import { trendWeight } from '../expenditure/trend-weight';
import type { WeighIn } from './weigh-in.entity';

export interface WeightSeriesRow {
  date: CalendarDate;
  scaleWeightKg: number | null;
  /** As the engine gives it, not rounded (draft — Ivan to confirm) */
  trendWeightKg: number | null;
}

/**
 * Scale weight and trend weight for every day of the range; `seriesRange` says
 * what a bound left out means, and how many days it covers.
 *
 * The weigh-ins go in date order and include those before `from`: the trend
 * on the first day of the range depends on them.
 */
export function weightSeries(
  weighIns: readonly Pick<WeighIn, 'date' | 'weightKg'>[],
  asked: { from?: CalendarDate; to?: CalendarDate },
): WeightSeriesRow[] {
  const range = seriesRange('A weight series', asked, {
    first: weighIns.at(0)?.date,
    last: weighIns.at(-1)?.date,
  });
  if (!range) return [];

  const kgByDate = new Map(weighIns.map((w) => [w.date, w.weightKg]));
  const inRange = datesIn(range).map((date) => ({
    date,
    scaleWeightKg: kgByDate.get(date) ?? null,
  }));
  const before = weighIns
    .filter((w) => w.date < range.from)
    .map((w) => ({ date: w.date, scaleWeightKg: w.weightKg }));

  const trend = trendWeight([...before, ...inRange]);
  return inRange.map((day, i) => ({
    ...day,
    trendWeightKg: trend[before.length + i],
  }));
}
