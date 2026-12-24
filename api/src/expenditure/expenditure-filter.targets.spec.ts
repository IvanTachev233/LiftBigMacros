import { estimateExpenditure } from './expenditure-filter';
import {
  DAY_29,
  EVENT_DAY,
  EVENT_HISTORIES,
  halfCase,
  HISTORIES,
  historyOf,
  LIMITS,
  seeds,
  sparseCase,
  startedAt,
  STARTS,
  STEP,
  stepCase,
  waterCase,
} from './testing/judged-cases';
import {
  differences,
  errorsKcal,
  largestAbsolute,
  mean,
  meanAbsolute,
  median,
} from './testing/measures';

// The targets of ADR 0002. The limits are the ADR's. Which statistic each one
// is read as is in the test's name or the comment above it, and is a draft:
// (draft — Ivan to confirm). The water and half-intake targets are not drafts:
// Ivan set their limits and readings on 2026-12-24. A target the filter can't
// meet stays as it is and fails, until Ivan decides whether the target or the
// filter changes.

// The start is never the true value, which would hand the filter the answer.
// The two starts are measured apart: together, their errors would cancel.
// (draft — Ivan to confirm)
describe.each(STARTS)(
  'expenditure targets, started %s',
  (_start, startKcal) => {
    const filter = startedAt(
      (days, options) =>
        estimateExpenditure(days, options).map((day) => day.estimateKcal),
      startKcal,
    );

    describe('constant 2,500 kcal with ±1 kg of noise, days 29 to 120 of 100 histories together', () => {
      const errors = () =>
        seeds(HISTORIES).flatMap((seed) =>
          errorsKcal(filter, historyOf(seed)).slice(DAY_29),
        );

      it('has a mean absolute error under 100 kcal', () => {
        expect(meanAbsolute(errors())).toBeLessThan(LIMITS.constantError);
      });

      it('has a bias, the mean signed error, under 30 kcal either way', () => {
        expect(Math.abs(mean(errors()))).toBeLessThan(LIMITS.constantBias);
      });
    });

    // The weigh-in 21 days after the step day is the first to follow 21 whole
    // days at the new value.
    it('is within 150 kcal of 2,800 at 21 days after a step from 2,500, as the mean estimate of 100 histories', () => {
      const estimates = seeds(HISTORIES).map((seed) => {
        const { days } = historyOf(seed, stepCase);
        return filter(days)[EVENT_DAY + 21];
      });
      expect(Math.abs(mean(estimates) - STEP.newKcal)).toBeLessThan(
        LIMITS.step,
      );
    });

    // The target is Claude's: (draft — Ivan to confirm).
    it('is within 150 kcal of 2,800 at 28 days after a step from 2,500 with weigh-ins on about 3 days in 7, as the mean estimate of 100 histories', () => {
      const estimates = seeds(HISTORIES).map((seed) => {
        const { days } = historyOf(seed, { ...stepCase, ...sparseCase });
        return filter(days)[EVENT_DAY + 28];
      });
      expect(Math.abs(mean(estimates) - STEP.newKcal)).toBeLessThan(
        LIMITS.sparseStep,
      );
    });

    // The drop stays to the end of the history. Each history is compared with
    // the same seed without the drop, so noise is not counted as movement.
    // The limits and the reading are Ivan's, 2026-12-24: the farthest move on
    // any day of a history, in the middle one of the 10 and in the worst.
    it('moves less than 150 kcal in the middle history of 10 and less than 300 in the worst, when 2 kg of water goes over 3 days', () => {
      const farthest = seeds(EVENT_HISTORIES).map((seed) => {
        const dropped = historyOf(seed, waterCase);
        return largestAbsolute(
          differences(filter(dropped.days), filter(historyOf(seed).days)),
        );
      });
      expect(median(farthest)).toBeLessThan(LIMITS.water);
      expect(Math.max(...farthest)).toBeLessThan(LIMITS.waterWorst);
    });

    // The limit is Ivan's, 2026-12-24.
    it('is within 240 kcal of the full-data estimate with half the intake days removed, as the mean absolute difference over days 29 to 120 in each of 10 histories', () => {
      const perHistory = seeds(EVENT_HISTORIES).map((seed) => {
        const half = historyOf(seed, halfCase);
        return meanAbsolute(
          differences(filter(half.days), filter(historyOf(seed).days)).slice(
            DAY_29,
          ),
        );
      });
      expect(Math.max(...perHistory)).toBeLessThan(LIMITS.halfIntake);
    });
  },
);
