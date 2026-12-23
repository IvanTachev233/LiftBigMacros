import { KCAL_PER_KG } from '../expenditure/day';
import { averageOf } from './averages';
import type { ReportDay } from './daily-series';

// What a stretch of days needs before a forecast over it is scored. The values
// are Claude's: (draft — Ivan to confirm)

/** Days from one forecast to the next. */
export const FORECAST_STEP_DAYS = 7;
/** Lower scores more stretches, with more of the intake filled in. */
export const LEAST_SHARE_OF_INTAKE = 0.75;
/** Trend weight at either end rests on at least this many recent weigh-ins. */
export const LEAST_WEIGH_INS_AT_AN_END = 3;
/** Recent: in this many days, the last of them the start or end day. */
export const END_DAYS = 7;

/** Days in a row, one for every calendar day. */
export type ForecastDay = Pick<
  ReportDay,
  'scaleWeightKg' | 'trendKg' | 'intakeKcal'
>;

/** A stretch of days over which a forecast can be compared with what happened. */
export interface Stretch {
  /** The index of the day the forecast is made on. */
  readonly startDay: number;
  readonly days: number;
  readonly intakeKcal: number;
  /** Trend weight on the last day minus trend weight on the start day. */
  readonly trendChangeKg: number;
}

/** Forecast minus what happened: above 0, more weight was forecast. */
export interface ForecastScore {
  readonly stretches: number;
  readonly biasKg: number;
  readonly absoluteKg: number;
  /** The same two spread over the days of the stretch. */
  readonly biasKcal: number;
  readonly absoluteKcal: number;
}

/**
 * The stretches of a given length that have enough data, a week apart. A
 * weigh-in comes before the day's food, so the food between the two trend
 * weights is that of the start day and the days after it, without the last day.
 * Missing intake counts as the average of the stretch.
 */
export function stretchesOf(
  days: readonly ForecastDay[],
  length: number,
): Stretch[] {
  const stretches: Stretch[] = [];
  for (
    let startDay = 0;
    startDay + length < days.length;
    startDay += FORECAST_STEP_DAYS
  ) {
    const endDay = startDay + length;
    const before = days[startDay].trendKg;
    const after = days[endDay].trendKg;
    const intake = averageOf(
      days.slice(startDay, endDay).flatMap((day) => day.intakeKcal ?? []),
    );
    if (
      before !== null &&
      after !== null &&
      intake !== null &&
      intake.count >= length * LEAST_SHARE_OF_INTAKE &&
      isWeighed(days, startDay) &&
      isWeighed(days, endDay)
    ) {
      stretches.push({
        startDay,
        days: length,
        intakeKcal: intake.mean * length,
        trendChangeKg: after - before,
      });
    }
  }
  return stretches;
}

function isWeighed(days: readonly ForecastDay[], day: number): boolean {
  const weighIns = days
    .slice(Math.max(day - END_DAYS + 1, 0), day + 1)
    .filter(({ scaleWeightKg }) => scaleWeightKg !== null);
  return weighIns.length >= LEAST_WEIGH_INS_AT_AN_END;
}

/**
 * How many of the stretches, which come in date order, can be picked so that no
 * two share a day.
 */
export function countSeparate(stretches: readonly Stretch[]): number {
  let count = 0;
  let free = 0;
  for (const { startDay, days } of stretches) {
    if (startDay >= free) {
      count += 1;
      free = startDay + days;
    }
  }
  return count;
}

/**
 * Scores one method: the figure it gives on the start day is taken to hold for
 * the whole stretch. `null` when there is no stretch to score.
 */
export function scoreForecasts(
  stretches: readonly Stretch[],
  expenditureOn: (startDay: number) => number,
): ForecastScore | null {
  const errors = stretches.map((stretch) => {
    const spentKcal = expenditureOn(stretch.startDay) * stretch.days;
    const forecastKg = (stretch.intakeKcal - spentKcal) / KCAL_PER_KG;
    const kg = forecastKg - stretch.trendChangeKg;
    return { kg, kcal: (kg * KCAL_PER_KG) / stretch.days };
  });
  const kg = averageOf(errors.map((error) => error.kg));
  const kcal = averageOf(errors.map((error) => error.kcal));
  return (
    kg &&
    kcal && {
      stretches: kg.count,
      biasKg: kg.mean,
      absoluteKg: kg.meanAbsolute,
      biasKcal: kcal.mean,
      absoluteKcal: kcal.meanAbsolute,
    }
  );
}
