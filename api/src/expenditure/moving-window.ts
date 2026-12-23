import { daysBetween, KCAL_PER_KG, type DayInput } from './day';
import {
  requireEstimateInput,
  type ExpenditureOptions,
} from './estimate-input';

/** Higher is steadier, and slower to show a change. 3 weeks is the plan's. */
export const MOVING_WINDOW_DAYS = 21;

/** A line can't be fitted to fewer. */
const FEWEST_WEIGH_INS = 2;

/**
 * Option B of ADR 0002, the comparison the filter must beat: for each day given,
 * the average intake of the last 21 days minus the slope of scale weight over
 * the same days times 7,700. The slope is a least squares fit.
 *
 * It takes what `estimateExpenditure` takes, and has no range and no holding.
 * The ADR gives it "no principled answer for missing days", so these are plain
 * choices (draft — Ivan to confirm):
 * - The 21 days include the day itself.
 * - A missing weigh-in or intake is left out of its window, never filled in.
 * - It gives the starting figure until the 21st day. After that it needs two
 *   weigh-ins and one day of intake in the window, and without them stays on the
 *   figure it last gave.
 * - Nothing keeps it above 0.
 */
export function estimateByMovingWindow(
  days: readonly DayInput[],
  options: ExpenditureOptions,
): number[] {
  requireEstimateInput(days, options);
  let kcal = options.startKcal;
  let first = 0;
  return days.map(({ date }, i) => {
    while (daysBetween(days[first].date, date) >= MOVING_WINDOW_DAYS) {
      first += 1;
    }
    if (daysBetween(days[0].date, date) >= MOVING_WINDOW_DAYS - 1) {
      kcal = expenditureOver(days.slice(first, i + 1)) ?? kcal;
    }
    return kcal;
  });
}

/** Expenditure over one window, or `null` when it has too little to go on. */
function expenditureOver(window: readonly DayInput[]): number | null {
  const intakes = window.flatMap(({ intakeKcal }) => intakeKcal ?? []);
  const weighIns = window.flatMap(({ date, scaleWeightKg }) =>
    scaleWeightKg === null
      ? []
      : { day: daysBetween(window[0].date, date), kg: scaleWeightKg },
  );
  if (intakes.length === 0 || weighIns.length < FEWEST_WEIGH_INS) {
    return null;
  }
  return average(intakes) - slopeKgPerDay(weighIns) * KCAL_PER_KG;
}

function slopeKgPerDay(
  weighIns: readonly { readonly day: number; readonly kg: number }[],
): number {
  const meanDay = average(weighIns.map(({ day }) => day));
  const meanKg = average(weighIns.map(({ kg }) => kg));
  let together = 0;
  let spread = 0;
  for (const { day, kg } of weighIns) {
    together += (day - meanDay) * (kg - meanKg);
    spread += (day - meanDay) ** 2;
  }
  return together / spread;
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
