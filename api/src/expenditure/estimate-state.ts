import type { ExpenditureEstimate } from './expenditure-filter';

/** How far an estimate can be trusted (Ivan, 2026-12-24). */
export enum EstimateState {
  /** Holding: it doesn't move, and waits for more data. */
  ON_PAUSE = 'ON_PAUSE',
  /** It moves, but the range is still wide. */
  UPDATING = 'UPDATING',
  /** The range is narrow enough to set calories by. */
  CONFIDENT = 'CONFIDENT',
}

/**
 * The widest range, from low to high, of a confident estimate. Higher is
 * confident sooner, and more often wrong after a bad start. Measured on the
 * generated histories by `testing/range-widths.ts`; the figures are in
 * docs/adr/0002. (Ivan, 2026-12-25)
 */
export const CONFIDENT_RANGE_KCAL = 500;

export function estimateState({
  lowKcal,
  highKcal,
  holding,
}: ExpenditureEstimate): EstimateState {
  if (holding) return EstimateState.ON_PAUSE;
  return highKcal - lowKcal <= CONFIDENT_RANGE_KCAL
    ? EstimateState.CONFIDENT
    : EstimateState.UPDATING;
}
