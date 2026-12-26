import { MAINTAIN_KG } from '../../core/goal-rules';
import { SetGoal } from '../../core/goals.service';
import { roundTo } from '../../core/nutrition';
import { TrendDay } from '../../core/weigh-ins.service';
import { addDays, daysBetween } from '../log/days';

/** How a goal went, or goes, by trend weight */
export interface Progress {
  startKg: number;
  /** Now, or on the last day of a past goal */
  endKg: number;
  /** For an old goal to maintain, which had no target weight: the weight it started at */
  targetKg: number;
  /** From 0 to 100; null when maintaining */
  percentDone: number | null;
  /** To the target, above 0; 0 once it is reached, and when maintaining */
  leftKg: number;
  /** Below, in or above the range; null unless maintaining */
  range: 'below' | 'in' | 'above' | null;
  /** The days it has lasted, of which both ends count */
  days: number;
  /** Below 0 when weight was lost */
  kgPerWeek: number;
}

/** As it is shown, to one decimal place, like the check-in of the API does */
const shownKg = (kg: number) => roundTo(kg, 1);

/** The trend weight of a day; of the first one there is, for a day before it */
export const trendOn = (trend: readonly TrendDay[], date: string): number =>
  ([...trend].reverse().find((day) => day.date <= date) ?? trend[0]).trendWeightKg;

/** Null without a trend weight, as when every weigh-in was deleted */
export function progressOf(goal: SetGoal, trend: readonly TrendDay[], today: string): Progress | null {
  if (!trend.length) return null;
  const endsOn = goal.endsOn ?? today;
  const startKg = trendOn(trend, goal.since);
  const endKg = trendOn(trend, endsOn);
  const targetKg = goal.targetWeightKg ?? shownKg(startKg);
  // One that starts tomorrow, as after travelling west, counts as a day too
  const days = Math.max(1, daysBetween(goal.since, endsOn) + 1);
  const both = {
    startKg,
    endKg,
    targetKg,
    days,
    kgPerWeek: ((endKg - startKg) / days) * 7,
  };

  if (goal.kind === 'MAINTAIN') {
    return {
      ...both,
      percentDone: null,
      leftKg: 0,
      range: rangeOf(endKg, targetKg),
    };
  }
  const direction = goal.kind === 'GAIN' ? 1 : -1;
  const reached = direction * (targetKg - shownKg(endKg)) <= 0;
  const leftKg = reached ? 0 : direction * (targetKg - endKg);
  const wholeKg = direction * (targetKg - startKg);
  const percent = wholeKg > 0 ? Math.round((1 - leftKg / wholeKg) * 100) : 0;
  // Not 100 before the target is reached
  const percentDone = reached ? 100 : Math.min(99, Math.max(0, percent));
  return { ...both, percentDone, leftKg, range: null };
}

export function rangeOf(kg: number, targetKg: number): 'below' | 'in' | 'above' {
  const away = roundTo(shownKg(kg) - targetKg, 1);
  return away < -MAINTAIN_KG ? 'below' : away > MAINTAIN_KG ? 'above' : 'in';
}

/** The day a target is reached at a steady speed, counted from another */
export const endDate = (from: string, leftKg: number, speedKgPerWeek: number): string =>
  addDays(from, Math.round((leftKg / speedKgPerWeek) * 7));

/** Where the plan had the weight on each day: at the goal's speed as far as its target, or on it when maintaining */
export function plannedKg(goal: SetGoal, { startKg, targetKg }: Progress, date: string): number {
  if (goal.kind === 'MAINTAIN') return targetKg;
  const kg = (daysBetween(goal.since, date) / 7) * (goal.speedKgPerWeek ?? 0);
  return goal.kind === 'GAIN' ? Math.min(startKg + kg, targetKg) : Math.max(startKg - kg, targetKg);
}

/** "9 weeks", "1 week" or, for less than a fortnight, "8 days" (draft — Ivan to confirm) */
export function lengthOf(days: number): { count: number; unit: string } {
  const [count, unit] = days < 14 ? [days, 'day'] : [Math.round(days / 7), 'week'];
  return { count, unit: count === 1 ? unit : `${unit}s` };
}
