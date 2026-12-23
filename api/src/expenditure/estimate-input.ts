import { daysBetween, type DayInput } from './day';

export interface ExpenditureOptions {
  /** The figure the estimate starts from. */
  readonly startKcal: number;
}

/**
 * Checks what a method of estimating expenditure is given: a starting figure
 * above 0, and days in ascending date order with finite values or `null`.
 *
 * @throws {RangeError} naming the day that is wrong
 */
export function requireEstimateInput(
  days: readonly DayInput[],
  { startKcal }: ExpenditureOptions,
): void {
  if (!Number.isFinite(startKcal) || startKcal <= 0) {
    throw new RangeError(
      `The starting figure is a number of kcal above 0, not ${startKcal}`,
    );
  }
  days.forEach((day, i) => {
    requireUsable(day);
    if (i > 0 && daysBetween(days[i - 1].date, day.date) <= 0) {
      throw new RangeError(
        `Days go in date order, each once: ${day.date} follows ${days[i - 1].date}`,
      );
    }
  });
}

function requireUsable({ date, scaleWeightKg, intakeKcal }: DayInput): void {
  // Also false for a string, which would otherwise be joined on, not added.
  if (scaleWeightKg !== null && !Number.isFinite(scaleWeightKg)) {
    throw new RangeError(`The scale weight on ${date} is not a finite number`);
  }
  if (
    intakeKcal !== null &&
    !(Number.isFinite(intakeKcal) && intakeKcal >= 0)
  ) {
    throw new RangeError(`The intake on ${date} is not a number from 0 up`);
  }
}
