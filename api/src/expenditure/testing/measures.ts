import type { DayInput } from '../day';
import type { History } from './history-generator';

/** Measures shared by every method of estimating expenditure (ADR 0002). */

/** An estimate of expenditure in kcal for each day given. */
export type Estimator = (days: readonly DayInput[]) => readonly number[];

/** Estimate minus true expenditure in kcal, for every day of a history. */
export function errorsKcal(estimator: Estimator, history: History): number[] {
  return differences(
    estimator(history.days),
    history.truth.map((day) => day.expenditureKcal),
  );
}

/** The first series minus the second, value by value. */
export function differences(
  first: readonly number[],
  second: readonly number[],
): number[] {
  if (first.length !== second.length) {
    throw new RangeError(
      `Series of ${first.length} and ${second.length} values don't pair up`,
    );
  }
  return first.map((value, i) => value - second[i]);
}

export function mean(values: readonly number[]): number {
  requireValues(values);
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: readonly number[]): number {
  requireValues(values);
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2;
}

/** The mean distance from 0, whichever the direction. */
export function meanAbsolute(values: readonly number[]): number {
  return mean(values.map(Math.abs));
}

/** The largest distance from 0, whichever the direction. */
export function largestAbsolute(values: readonly number[]): number {
  requireValues(values);
  return Math.max(...values.map(Math.abs));
}

// An empty slice would otherwise measure 0 or -Infinity and pass any limit.
function requireValues(values: readonly number[]): void {
  if (values.length === 0) {
    throw new RangeError('Nothing to measure');
  }
}

export interface Step {
  /** The index of the first day at the new value. */
  readonly stepDay: number;
  readonly newKcal: number;
}

/** The mean size of the change from one day to the next, up or down. */
export function dayToDayChange(estimates: readonly number[]): number {
  return meanAbsolute(differences(estimates.slice(1), estimates.slice(0, -1)));
}

/** How near an estimate has to come after a step (ADR 0002). */
const NEAR_STEP_KCAL = 150;

/**
 * Days from a step until the estimate is less than 150 kcal from the new value
 * and stays so to the end of the series. `Infinity` when it never does.
 * (draft — Ivan to confirm)
 */
export function daysToStep(
  estimates: readonly number[],
  { stepDay, newKcal }: Step,
): number {
  if (!(stepDay in estimates)) {
    throw new RangeError(
      `The step is on day ${stepDay} of ${estimates.length} days`,
    );
  }
  const lastFar = estimates.findLastIndex(
    (kcal) => Math.abs(kcal - newKcal) >= NEAR_STEP_KCAL,
  );
  return lastFar === estimates.length - 1
    ? Infinity
    : Math.max(lastFar + 1 - stepDay, 0);
}

/** The mean of several series, day by day. */
export function meanSeries(series: readonly (readonly number[])[]): number[] {
  const [first = [], ...others] = series;
  if (others.some((other) => other.length !== first.length)) {
    throw new RangeError("Series of different lengths don't have a mean");
  }
  requireValues(first);
  return first.map((_, i) => mean(series.map((values) => values[i])));
}
