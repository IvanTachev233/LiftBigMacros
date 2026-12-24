import { estimateExpenditure } from './expenditure-filter';
import { estimateByMovingWindow } from './moving-window';
import {
  constantCase,
  DAY_29,
  estimatesOver,
  HISTORIES,
  startedAt,
  STARTS,
  STEP,
  stepCase,
  type Method,
} from './testing/judged-cases';
import { dayToDayChange, daysToStep, mean, median } from './testing/measures';

// ADR 0002: "Option B built as the comparison it must beat", on being steadier
// day to day and no slower to a step. How the first is read is a draft:
// (draft — Ivan to confirm). If the filter doesn't beat the comparison, the
// test stays as it is and fails, until Ivan decides.

const filter: Method = (days, options) =>
  estimateExpenditure(days, options).map((day) => day.estimateKcal);

describe.each(STARTS)(
  'the filter against the moving window, started %s',
  (_start, startKcal) => {
    // Changes between days 29 and 120 of each history, averaged over them all.
    it('changes less from day to day on the constant case', () => {
      const changeOf = (method: Method) =>
        mean(
          estimatesOver(
            HISTORIES,
            startedAt(method, startKcal),
            constantCase,
          ).map((estimates) => dayToDayChange(estimates.slice(DAY_29))),
        );
      expect(changeOf(filter)).toBeLessThan(changeOf(estimateByMovingWindow));
    });

    // In each history, the first day from which the estimate is under 150 kcal
    // from the new value and stays so to the end, 59 days after. The reading is
    // Ivan's, 2026-12-24: the middle one of 100 single histories, because a
    // person lives one history and not the mean of many. On the mean estimate
    // of the 100 the filter takes 20 days and the moving window 10.
    it('takes no more days to come within 150 kcal of a step from 2,500 to 2,800, and stay there, in the middle history of 100', () => {
      const daysOf = (method: Method) =>
        median(
          estimatesOver(HISTORIES, startedAt(method, startKcal), stepCase).map(
            (estimates) => daysToStep(estimates, STEP),
          ),
        );
      const filterDays = daysOf(filter);
      expect(filterDays).toBeLessThan(Infinity);
      expect(filterDays).toBeLessThanOrEqual(daysOf(estimateByMovingWindow));
    });
  },
);
