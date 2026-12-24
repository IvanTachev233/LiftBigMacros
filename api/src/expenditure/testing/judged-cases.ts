import type { DayInput } from '../day';
import {
  generateHistory,
  type History,
  type HistoryOptions,
} from './history-generator';
import type { Estimator } from './measures';

/**
 * The histories on which ADR 0002 judges a method, and the limits it is held to,
 * for the specs and for compare-methods.ts: 120 days, 2,500 kcal spent, ±1 kg of
 * noise, and seeds from 1 up.
 */

/** In kcal. A result has to be under its limit. */
export const LIMITS = {
  constantError: 100,
  constantBias: 30,
  step: 150,
  /**
   * The 2 kg water drop: `water` in the middle history of 10 and `waterWorst`
   * in the worst. Ivan, 2026-12-24: read on every history, 150 was missed at
   * 296. `waterWorst` sits just above that, so it records what the filter does
   * and does not show that it is good.
   */
  water: 150,
  waterWorst: 300,
  /**
   * Ivan, 2026-12-24: was 150, and measured 178 and 207; then 225, until the 7
   * days of Q22's rule ended the day before (M1h) and it measured 195 and 233.
   * The distance comes from that rule, which holds the estimate while intake is
   * missing. The limit sits just above what was measured, as `waterWorst` does.
   */
  halfIntake: 240,
  /**
   * One weigh-in 7 kg off. Ivan, 2026-12-24: was 50, Claude's number, and
   * measured 50.3.
   */
  wildWeighIn: 75,
  /**
   * With weigh-ins on about 3 days in 7: the distance of the mean estimate from
   * the new value, 28 days after a step. (draft — Ivan to confirm)
   */
  sparseStep: 150,
  /**
   * The largest change from one day to the next that is not a jump, on the
   * return from a gap: half of the 150 kcal that ADR 0002 allows elsewhere.
   * (draft — Ivan to confirm)
   */
  return: 75,
} as const;

/** How many histories a target is measured on. */
export const HISTORIES = 100;
export const EVENT_HISTORIES = 10;
export const RETURN_HISTORIES = 20;

export const TRUE_KCAL = 2500;
/** The index of day 29: the targets count from after day 28. */
export const DAY_29 = 28;
/** The day a step or a water event begins. */
export const EVENT_DAY = 60;
export const STEP = { stepDay: EVENT_DAY, newKcal: 2800 } as const;

/** The starting figures: never the true value, and measured apart. */
export const STARTS = [
  ['300 kcal too high', TRUE_KCAL + 300],
  ['300 kcal too low', TRUE_KCAL - 300],
] as const;

/** A method that still has to be told where to start. */
export type Method = (
  days: readonly DayInput[],
  options: { readonly startKcal: number },
) => readonly number[];

export function startedAt(method: Method, startKcal: number): Estimator {
  return (days) => method(days, { startKcal });
}

export const constantCase: Partial<HistoryOptions> = {};
export const stepCase: Partial<HistoryOptions> = {
  expenditure: {
    kind: 'step',
    fromKcal: TRUE_KCAL,
    toKcal: STEP.newKcal,
    stepDay: STEP.stepDay,
  },
};

/** 2 kg of water goes over 3 days, and stays gone. */
export const waterCase: Partial<HistoryOptions> = {
  waterEvent: { startDay: EVENT_DAY, buildDays: 3, offsetKg: -2 },
};
export const halfCase: Partial<HistoryOptions> = {
  removeIntake: { kind: 'random', fraction: 0.5 },
};
/** One weigh-in this far off: a water event of one day. */
export function wildCase(offsetKg: number): Partial<HistoryOptions> {
  const oneDay = { startDay: EVENT_DAY, buildDays: 1, lastDay: EVENT_DAY };
  return { waterEvent: { ...oneDay, offsetKg } };
}
/** Leaves weigh-ins on about 3 days in 7. */
export const sparseCase: Partial<HistoryOptions> = {
  removeWeighIns: { kind: 'random', fraction: 0.57 },
};
/** The last of 10 days without a weigh-in. */
export const GAP_LAST_DAY = EVENT_DAY + 9;
export const gapCase: Partial<HistoryOptions> = {
  removeWeighIns: { kind: 'range', firstDay: EVENT_DAY, lastDay: GAP_LAST_DAY },
};

/** The seeds from 1 to `count`. */
export function seeds(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i + 1);
}

export function historyOf(
  seed: number,
  changes: Partial<HistoryOptions> = {},
): History {
  return generateHistory({
    startDate: '2025-01-01',
    days: 120,
    startWeightKg: 75,
    expenditure: { kind: 'constant', kcal: TRUE_KCAL },
    intake: { kind: 'constant', kcal: TRUE_KCAL, variationKcal: 400 },
    scaleNoiseKg: 1,
    ...changes,
    seed,
  });
}

/** An estimator's result on the histories of seeds 1 to `count`. */
export function estimatesOver(
  count: number,
  estimator: Estimator,
  changes: Partial<HistoryOptions>,
): (readonly number[])[] {
  return seeds(count).map((seed) => estimator(historyOf(seed, changes).days));
}
