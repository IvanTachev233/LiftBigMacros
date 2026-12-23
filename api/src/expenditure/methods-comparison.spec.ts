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
import {
  dayToDayChange,
  daysToStep,
  mean,
  meanSeries,
} from './testing/measures';

// ADR 0002: "Option B built as the comparison it must beat", on being steadier
// day to day and no slower to a step. How each is read is a draft:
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

    // The first day from which the mean estimate of 100 histories is under
    // 150 kcal from the new value and stays so to the end, 59 days after.
    it('takes no more days to come within 150 kcal of a step from 2,500 to 2,800, and stay there', () => {
      const daysOf = (method: Method) =>
        daysToStep(
          meanSeries(
            estimatesOver(HISTORIES, startedAt(method, startKcal), stepCase),
          ),
          STEP,
        );
      const filterDays = daysOf(filter);
      expect(filterDays).toBeLessThan(Infinity);
      expect(filterDays).toBeLessThanOrEqual(daysOf(estimateByMovingWindow));
    });
  },
);
