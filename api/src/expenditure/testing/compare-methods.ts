import { estimateExpenditure } from '../expenditure-filter';
import { estimateByMovingWindow } from '../moving-window';
import { countDaysReport } from './count-days-report';
import { decisionReport } from './decision-report';
import type { HistoryOptions } from './history-generator';
import {
  constantCase,
  DAY_29,
  estimatesOver,
  EVENT_DAY,
  EVENT_HISTORIES,
  GAP_LAST_DAY,
  gapCase,
  halfCase,
  HISTORIES,
  LIMITS,
  RETURN_HISTORIES,
  sparseCase,
  startedAt,
  STARTS,
  STEP,
  stepCase,
  TRUE_KCAL,
  waterCase,
  wildCase,
  type Method,
} from './judged-cases';
import {
  dayToDayChange,
  daysToStep,
  differences,
  largestAbsolute,
  mean,
  meanAbsolute,
  meanSeries,
  median,
  type Estimator,
} from './measures';

// Prints the filter and the comparison side by side on the histories of
// ADR 0002: the two measures, every target with its limit, the figures behind
// Ivan's decisions on the targets, and the trial of task M1i. From api/:
//   npx ts-node src/expenditure/testing/compare-methods.ts

/** One number for each history, and the statistic a target is read as. */
interface Measured {
  readonly agreed: number;
  readonly perSeed: readonly number[];
}

export interface Case {
  readonly name: string;
  readonly statistic: string;
  /** Under this, or `null` for a measure without a target. */
  readonly limit: number | null;
  /** What ADR 0002 asks of the filter against the moving window, if it does. */
  readonly againstWindow?: 'less' | 'no more';
  readonly measure: (estimator: Estimator) => Measured;
}

const CASES: readonly Case[] = [
  {
    name: 'Day-to-day change, constant case',
    statistic: 'mean of 100, days 29-120',
    limit: null,
    againstWindow: 'less',
    measure: (estimator) => {
      const perSeed = settled(estimator, HISTORIES, constantCase).map(
        dayToDayChange,
      );
      return { agreed: mean(perSeed), perSeed };
    },
  },
  {
    name: 'Days to within 150 of a step',
    statistic: 'median of 100, to stay',
    limit: null,
    againstWindow: 'no more',
    measure: (estimator) => {
      const perSeed = stepDays(estimator);
      return { agreed: median(perSeed), perSeed };
    },
  },
  {
    name: 'The same, on the mean estimate',
    statistic: 'mean curve of 100, to stay',
    limit: null,
    measure: (estimator) => ({
      agreed: daysToStep(
        meanSeries(estimatesOver(HISTORIES, estimator, stepCase)),
        STEP,
      ),
      perSeed: stepDays(estimator),
    }),
  },
  {
    name: 'Constant 2,500: absolute error',
    statistic: 'mean of 100, days 29-120',
    limit: LIMITS.constantError,
    measure: (estimator) => {
      const errors = constantErrors(estimator);
      return {
        agreed: meanAbsolute(errors.flat()),
        perSeed: errors.map(meanAbsolute),
      };
    },
  },
  {
    name: 'Constant 2,500: bias, either way',
    statistic: 'mean of 100, days 29-120',
    limit: LIMITS.constantBias,
    measure: (estimator) => {
      const errors = constantErrors(estimator);
      return {
        agreed: Math.abs(mean(errors.flat())),
        perSeed: errors.map((values) => Math.abs(mean(values))),
      };
    },
  },
  {
    name: 'Step to 2,800: distance on day 21',
    statistic: 'mean of 100',
    limit: LIMITS.step,
    measure: (estimator) => {
      const errors = estimatesOver(HISTORIES, estimator, stepCase).map(
        (estimates) => estimates[EVENT_DAY + 21] - STEP.newKcal,
      );
      return {
        agreed: Math.abs(mean(errors)),
        perSeed: errors.map(Math.abs),
      };
    },
  },
  {
    name: 'Water, -2 kg: farthest move',
    statistic: 'median of 10',
    limit: LIMITS.water,
    measure: (estimator) => {
      const perSeed = waterMoves(estimator);
      return { agreed: median(perSeed), perSeed };
    },
  },
  {
    name: 'Water, -2 kg: farthest move',
    statistic: 'worst of 10',
    limit: LIMITS.waterWorst,
    measure: (estimator) => worst(waterMoves(estimator)),
  },
  {
    name: 'Half the intake: from full data',
    statistic: 'worst of 10, days 29-120',
    limit: LIMITS.halfIntake,
    measure: (estimator) =>
      worst(
        againstPlain(estimator, halfCase).map((values) =>
          meanAbsolute(values.slice(DAY_29)),
        ),
      ),
  },
  {
    name: '10-day gap: farthest move in it',
    statistic: 'worst of 20, must be 0',
    limit: Number.MIN_VALUE,
    measure: (estimator) =>
      worst(
        estimatesOver(RETURN_HISTORIES, estimator, gapCase).map((estimates) => {
          const before = estimates[EVENT_DAY - 1];
          const inGap = estimates.slice(EVENT_DAY, GAP_LAST_DAY + 1);
          return largestAbsolute(inGap.map((kcal) => kcal - before));
        }),
      ),
  },
  {
    name: '10-day gap: change on return',
    statistic: 'worst of 20',
    limit: LIMITS.return,
    measure: (estimator) =>
      worst(
        estimatesOver(RETURN_HISTORIES, estimator, gapCase).map((estimates) =>
          Math.abs(estimates[GAP_LAST_DAY + 1] - estimates[GAP_LAST_DAY]),
        ),
      ),
  },
  {
    name: 'Weigh-in 7 kg off: farthest move',
    statistic: 'worst of 20, up and down',
    limit: LIMITS.wildWeighIn,
    measure: (estimator) =>
      worst(
        [7, -7].flatMap((offsetKg) =>
          againstPlain(estimator, wildCase(offsetKg), RETURN_HISTORIES).map(
            largestAbsolute,
          ),
        ),
      ),
  },
  {
    name: 'Sparse step: distance on day 28',
    statistic: 'mean of 100',
    limit: LIMITS.sparseStep,
    measure: (estimator) => {
      const errors = estimatesOver(HISTORIES, estimator, {
        ...stepCase,
        ...sparseCase,
      }).map((estimates) => estimates[EVENT_DAY + 28] - STEP.newKcal);
      return {
        agreed: Math.abs(mean(errors)),
        perSeed: errors.map(Math.abs),
      };
    },
  },
];

const METHODS: readonly (readonly [string, Method])[] = [
  [
    'Filter',
    (days, options) =>
      estimateExpenditure(days, options).map((day) => day.estimateKcal),
  ],
  ['Moving window', estimateByMovingWindow],
];

function settled(
  estimator: Estimator,
  count: number,
  changes: Partial<HistoryOptions>,
): number[][] {
  return estimatesOver(count, estimator, changes).map((estimates) =>
    estimates.slice(DAY_29),
  );
}

function constantErrors(estimator: Estimator): number[][] {
  return settled(estimator, HISTORIES, constantCase).map((estimates) =>
    estimates.map((kcal) => kcal - TRUE_KCAL),
  );
}

/** Each history minus the same seed with nothing changed. */
function againstPlain(
  estimator: Estimator,
  changes: Partial<HistoryOptions>,
  count: number = EVENT_HISTORIES,
): number[][] {
  const plain = estimatesOver(count, estimator, constantCase);
  return estimatesOver(count, estimator, changes).map((estimates, i) =>
    differences(estimates, plain[i]),
  );
}

/** In each of 100 histories, the days to come within 150 kcal of the step. */
function stepDays(estimator: Estimator): number[] {
  return estimatesOver(HISTORIES, estimator, stepCase).map((estimates) =>
    daysToStep(estimates, STEP),
  );
}

/** In each of 10 histories, the farthest the water drop moves the estimate. */
function waterMoves(estimator: Estimator): number[] {
  return againstPlain(estimator, waterCase).map(largestAbsolute);
}

function worst(perSeed: readonly number[]): Measured {
  return { agreed: Math.max(...perSeed), perSeed };
}

function shown(value: number): string {
  return value === Infinity ? 'never' : value.toFixed(1);
}

function verdict({ agreed }: Measured, limit: number | null): string {
  if (limit === null) {
    return '';
  }
  return agreed < limit ? 'met' : 'NOT MET';
}

function line(cells: readonly string[]): string {
  const widths = [34, 28, 6, 8, 8, 8, 9, 8, 8, 8, 9];
  return cells
    .map((cell, i) =>
      i < 2 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]),
    )
    .join(' ')
    .trimEnd();
}

function report(): string {
  const methodHeaders = ['agreed', 'median', 'worst', ''];
  const lines = [
    'All values in kcal, but for the days to a step.',
    'agreed: the statistic named. median, worst: over the single histories.',
    'The limits are those of ADR 0002; 75 kcal on return and the sparse step are drafts.',
    'Sparse: weigh-ins on about 3 days in 7.',
  ];
  for (const [start, startKcal] of STARTS) {
    lines.push(
      '',
      `Started ${start} (${startKcal} kcal)`,
      line(['', '', '', ...METHODS.flatMap(([name]) => [name, '', '', ''])]),
      line([
        'Case',
        'Agreed statistic',
        'limit',
        ...METHODS.flatMap(() => methodHeaders),
      ]),
    );
    for (const { name, statistic, limit, measure } of CASES) {
      const cells = METHODS.flatMap(([, method]) => {
        const measured = measure(startedAt(method, startKcal));
        return [
          shown(measured.agreed),
          shown(median(measured.perSeed)),
          shown(Math.max(...measured.perSeed)),
          verdict(measured, limit),
        ];
      });
      const limitShown = limit === null ? '-' : limit.toFixed(0);
      lines.push(line([name, statistic, limitShown, ...cells]));
    }
  }
  return lines.join('\n');
}

console.log(
  [report(), decisionReport(METHODS), countDaysReport(CASES)].join('\n\n'),
);
