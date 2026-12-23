import { daysBetween, type CalendarDate, type DayInput } from './day';

/**
 * How fast a weigh-in fades: after this many days it counts for 1/e (37%) of
 * a new one. Higher is steadier but later: with daily weigh-ins, the trend
 * trails a steady gain or loss by about this many days.
 * The cost of 10 days: 0.68 kg behind a steady change of 0.5 kg a week.
 */
export const TREND_TIME_CONSTANT_DAYS = 10;

/**
 * Trend weight in kg for each day given: the average of the weigh-ins so far,
 * each counting `exp(-age / TREND_TIME_CONSTANT_DAYS)`. It is `null` before the
 * first weigh-in and stays where it was on a day without one. Missing days can
 * be `null` entries or left out. Days must be in ascending date order, so a
 * caller that has them in another order sorts them first.
 *
 * The textbook form moves the trend `1 - exp(-gap / constant)` of the way to
 * each weigh-in. Here a weigh-in is one reading among the earlier ones, so a
 * single one after a gap pulls the trend less than that, and the first one
 * doesn't dominate the early days.
 */
export function trendWeight(
  days: readonly Pick<DayInput, 'date' | 'scaleWeightKg'>[],
): (number | null)[] {
  let trendKg: number | null = null;
  let lastWeighIn: CalendarDate | null = null;
  // What the weigh-ins so far count for together, where a new one counts 1.
  let readings = 0;

  return days.map(({ date, scaleWeightKg }, i) => {
    if (i > 0 && daysBetween(days[i - 1].date, date) <= 0) {
      throw new RangeError(
        `Days go in date order, each once: ${date} follows ${days[i - 1].date}`,
      );
    }
    if (scaleWeightKg === null) {
      return trendKg;
    }
    // Also false for a string, which would otherwise be joined on, not added.
    if (!Number.isFinite(scaleWeightKg)) {
      throw new RangeError(
        `The scale weight on ${date} is not a finite number`,
      );
    }
    if (trendKg === null || lastWeighIn === null) {
      trendKg = scaleWeightKg;
      readings = 1;
    } else {
      const gapDays = daysBetween(lastWeighIn, date);
      readings = readings * Math.exp(-gapDays / TREND_TIME_CONSTANT_DAYS) + 1;
      trendKg += (scaleWeightKg - trendKg) / readings;
    }
    lastWeighIn = date;
    return trendKg;
  });
}
