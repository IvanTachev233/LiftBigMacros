import { CONFIDENT_RANGE_KCAL } from '../estimate-state';
import { estimateExpenditure } from '../expenditure-filter';
import {
  constantCase,
  gapCase,
  halfCase,
  HISTORIES,
  historyOf,
  seeds,
  sparseCase,
  stepCase,
  TRUE_KCAL,
  waterCase,
} from './judged-cases';
import { mean, median } from './measures';

/**
 * Prints what each width of range would call confident on the generated
 * histories, for choosing CONFIDENT_RANGE_KCAL:
 * npx ts-node src/expenditure/testing/range-widths.ts
 */

const WIDTHS_KCAL = [400, 450, 500, 550, 600, 700, 800];
/** As far off as the tests start, and as a formula can miss (ADR 0006). */
const STARTS_OFF_KCAL = [300, 600];
const NEAR_KCAL = 150;
const CASES = {
  'constant expenditure': constantCase,
  'a step of 300 kcal': stepCase,
  '2 kg of water': waterCase,
  'half the intake': halfCase,
  'sparse weigh-ins': sparseCase,
  '10 days without a weigh-in': gapCase,
};

interface Day {
  readonly number: number;
  readonly errorKcal: number;
  readonly widthKcal: number;
  readonly holding: boolean;
}

function daysOf(
  seed: number,
  changes: (typeof CASES)[keyof typeof CASES],
  startKcal: number,
): Day[] {
  const { days, truth } = historyOf(seed, changes);
  return estimateExpenditure(days, { startKcal }).map((estimate, i) => ({
    number: i + 1,
    errorKcal: Math.abs(estimate.estimateKcal - truth[i].expenditureKcal),
    widthKcal: estimate.highKcal - estimate.lowKcal,
    holding: estimate.holding,
  }));
}

const percent = (share: number) => `${(100 * share).toFixed(0)}%`;

for (const offKcal of STARTS_OFF_KCAL) {
  for (const [name, changes] of Object.entries(CASES)) {
    const histories = [offKcal, -offKcal].flatMap((off) =>
      seeds(HISTORIES).map((seed) => daysOf(seed, changes, TRUE_KCAL + off)),
    );
    console.log(`\n${name}, started ${offKcal} kcal off`);
    console.table(
      Object.fromEntries(
        WIDTHS_KCAL.map((width) => {
          const confident = histories.map((days) =>
            days.filter((d) => !d.holding && d.widthKcal <= width),
          );
          const errors = confident.flat().map((d) => d.errorKcal);
          const label = width === CONFIDENT_RANGE_KCAL ? `${width} *` : width;
          return [
            label,
            {
              'days confident': percent(
                errors.length / histories.flat().length,
              ),
              'median first day': median(
                confident.map((days) => days.at(0)?.number ?? Infinity),
              ),
              'mean error': Math.round(mean(errors)),
              [`within ${NEAR_KCAL} kcal`]: percent(
                errors.filter((kcal) => kcal < NEAR_KCAL).length /
                  errors.length,
              ),
            },
          ];
        }),
      ),
    );
  }
}
