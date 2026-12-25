import type { BodyDataView } from '../body-data/body-data.service';
import { datesIn, seriesRange } from '../common/series-range';
import { addDays, type CalendarDate } from '../expenditure/day';
import {
  estimateState,
  type EstimateState,
} from '../expenditure/estimate-state';
import { estimateExpenditure } from '../expenditure/expenditure-filter';
import {
  ageInYearOf,
  startingExpenditure,
} from '../expenditure/starting-expenditure';
import { trendWeight } from '../expenditure/trend-weight';
import type { WeighInView } from '../weigh-ins/weigh-ins.service';

// Energy balance looks at the same 7 days as the rule of Q22: those before the
// day itself, whose intake isn't usable yet
const BALANCE_DAYS = 7;

export interface DayIntake {
  readonly date: CalendarDate;
  readonly kcal: number;
}

/** What a user logged, each in date order and with only the days that count */
export interface LoggedHistory {
  readonly weighIns: readonly WeighInView[];
  /** Days with food above 0 kcal, logged or imported, not partly logged */
  readonly usableIntake: readonly DayIntake[];
}

/** One day's expenditure, not rounded (draft — Ivan to confirm) */
export interface ExpenditureRow {
  date: CalendarDate;
  estimateKcal: number;
  lowKcal: number;
  highKcal: number;
  state: EstimateState;
  /** `null` before the first weigh-in */
  trendWeightKg: number | null;
  /**
   * Average intake over the usable days of the 7 before, minus the estimate;
   * `null` without a usable day
   */
  energyBalanceKcal: number | null;
}

/**
 * The estimate of expenditure for every day of the range; `seriesRange` says
 * what a bound left out means, and how many days it covers. There are no rows
 * before the history's first day, nor any without a weigh-in.
 *
 * The estimate is worked out from the whole history up to the range's end,
 * starting from the formula of ADR 0006 on the first day: the age then, and the
 * weight of the first weigh-in.
 *
 * What is eaten on a day counts from the next day on. So with the user's today
 * as the end, today's food is left out without the API knowing the date.
 */
export function expenditureSeries(
  { weighIns, usableIntake }: LoggedHistory,
  { yearOfBirth, ...body }: BodyDataView,
  asked: { from?: CalendarDate; to?: CalendarDate },
): ExpenditureRow[] {
  const kgByDate = new Map(weighIns.map((w) => [w.date, w.weightKg]));
  const kcalByDate = new Map(usableIntake.map((d) => [d.date, d.kcal]));
  const loggedDates = [
    ...new Set([...kgByDate.keys(), ...kcalByDate.keys()]),
  ].sort();
  const first = loggedDates.at(0);
  const range = seriesRange('An expenditure series', asked, {
    first,
    last: loggedDates.at(-1),
  });
  if (!range || first === undefined || first > range.to) return [];
  if (weighIns.length === 0 || weighIns[0].date > range.to) return [];

  const from = range.from < first ? first : range.from;
  const before = loggedDates.filter((date) => date < from);
  const days = [...before, ...datesIn({ from, to: range.to })].map((date) => ({
    date,
    scaleWeightKg: kgByDate.get(date) ?? null,
    intakeKcal: kcalByDate.get(date) ?? null,
  }));
  const estimates = estimateExpenditure(days, {
    startKcal: startingExpenditure({
      ...body,
      age: ageInYearOf(first, yearOfBirth),
      weightKg: weighIns[0].weightKg,
    }),
  });
  const trend = trendWeight(days);
  // From BALANCE_DAYS before the first row, so row i has those from i on
  const intake = datesIn({
    from: addDays(from, -BALANCE_DAYS),
    to: range.to,
  }).map((date) => kcalByDate.get(date));

  return days.slice(before.length).map(({ date }, i) => {
    const estimate = estimates[before.length + i];
    const { estimateKcal, lowKcal, highKcal } = estimate;
    const eatenKcal = average(intake.slice(i, i + BALANCE_DAYS));
    return {
      date,
      estimateKcal,
      lowKcal,
      highKcal,
      state: estimateState(estimate),
      trendWeightKg: trend[before.length + i],
      energyBalanceKcal: eatenKcal === null ? null : eatenKcal - estimateKcal,
    };
  });
}

function average(values: readonly (number | undefined)[]): number | null {
  const known = values.filter((value) => value !== undefined);
  return known.length === 0
    ? null
    : known.reduce((sum, value) => sum + value, 0) / known.length;
}
