import {
  estimateExpenditure,
  LARGEST_MOVE_KCAL,
  SHIFT_WINDOW,
  type CountDaysTrial,
} from '../expenditure-filter';
import { estimateByMovingWindow } from '../moving-window';
import type { Case } from './compare-methods';
import {
  DAY_29,
  estimatesOver,
  EVENT_DAY,
  HISTORIES,
  LIMITS,
  sparseCase,
  startedAt,
  STARTS,
  STEP,
  stepCase,
  TRUE_KCAL,
  waterCase,
} from './judged-cases';
import {
  differences,
  largestAbsolute,
  mean,
  meanAbsolute,
  median,
  type Estimator,
} from './measures';

/**
 * The trial of task M1i: the filter with its cap and its shift rule counting
 * weigh-ins, as they do, and counting days. It goes away with `CountDaysTrial`,
 * once Ivan has chosen.
 */

const TRIALS: readonly (readonly [string, CountDaysTrial])[] = [
  ['weigh-ins', {}],
  ['cap by days', { cap: true }],
  ['shift by days', { shift: true }],
  ['both by days', { cap: true, shift: true }],
];

/** A measure on sparse weigh-ins. None of these has a target. */
interface SparseRow {
  readonly name: string;
  readonly statistic: string;
  readonly measure: (estimator: Estimator) => number;
}

const SPARSE_ROWS: readonly SparseRow[] = [
  {
    name: 'Step: distance on day 21',
    statistic: 'mean of 100',
    measure: (estimator) => Math.abs(mean(sparseStepErrors(estimator, 21))),
  },
  {
    name: `Step: % within ${LIMITS.sparseStep} on day 28`,
    statistic: 'share of 100',
    measure: (estimator) =>
      100 *
      mean(
        sparseStepErrors(estimator, 28).map((error) =>
          Math.abs(error) < LIMITS.sparseStep ? 1 : 0,
        ),
      ),
  },
  {
    name: 'Constant 2,500: absolute error',
    statistic: 'mean of 100, days 29-120',
    measure: (estimator) =>
      meanAbsolute(
        estimatesOver(HISTORIES, estimator, sparseCase).flatMap((estimates) =>
          estimates.slice(DAY_29).map((kcal) => kcal - TRUE_KCAL),
        ),
      ),
  },
  {
    name: 'Water, -2 kg: farthest move',
    statistic: 'median of 100',
    measure: (estimator) => median(sparseWaterMoves(estimator)),
  },
  {
    name: 'Water, -2 kg: farthest move',
    statistic: 'worst of 100',
    measure: (estimator) => Math.max(...sparseWaterMoves(estimator)),
  },
];

export function countDaysReport(cases: readonly Case[]): string {
  const lines = [
    'The rules counting weigh-ins or days (the trial of task M1i)',
    '============================================================',
    `The first column is the filter as it is: the cap allows ${LARGEST_MOVE_KCAL} kcal a weigh-in, and the shift`,
    `rule looks at the last ${SHIFT_WINDOW} weigh-ins. By days, the cap allows ${LARGEST_MOVE_KCAL} kcal for each day since the`,
    `previous weigh-in, and the shift rule looks at the weigh-ins of the last ${SHIFT_WINDOW} days.`,
    "A limit with * is the moving window's figure, which ADR 0002 compares the filter with.",
  ];
  for (const [start, startKcal] of STARTS) {
    const estimators = TRIALS.map(([, trial]) =>
      startedAt(
        (days, options) =>
          estimateExpenditure(days, options, trial).map(
            (day) => day.estimateKcal,
          ),
        startKcal,
      ),
    );
    const movingWindow = startedAt(estimateByMovingWindow, startKcal);
    lines.push(
      '',
      `Started ${start} (${startKcal} kcal)`,
      line(['Target', 'Statistic', 'limit', ...TRIALS.map(([name]) => name)]),
      ...cases.flatMap(({ name, statistic, limit, againstWindow, measure }) => {
        if (limit === null && againstWindow === undefined) {
          return [];
        }
        const most = limit ?? measure(movingWindow).agreed;
        const cells = estimators.map((estimator) => {
          const { agreed } = measure(estimator);
          const met =
            agreed < most ||
            (againstWindow === 'no more' &&
              agreed === most &&
              agreed < Infinity);
          return `${shown(agreed)} ${met ? 'met' : 'NOT MET'}`;
        });
        const limitShown =
          limit === null ? `${shown(most)}*` : limit.toFixed(0);
        return line([name, statistic, limitShown, ...cells]);
      }),
      'Without a target, on weigh-ins on about 3 days in 7',
      ...SPARSE_ROWS.map(({ name, statistic, measure }) =>
        line([
          name,
          statistic,
          '-',
          ...estimators.map((estimator) => measure(estimator).toFixed(1)),
        ]),
      ),
    );
  }
  return lines.join('\n');
}

/** Each of 100 estimates minus the new value, this many days after a step. */
function sparseStepErrors(estimator: Estimator, days: number): number[] {
  return estimatesOver(HISTORIES, estimator, {
    ...stepCase,
    ...sparseCase,
  }).map((estimates) => estimates[EVENT_DAY + days] - STEP.newKcal);
}

/**
 * In each of 100 histories, the farthest the water drop moves the estimate from
 * the same seed without it, which has its weigh-ins on the same days.
 */
function sparseWaterMoves(estimator: Estimator): number[] {
  const plain = estimatesOver(HISTORIES, estimator, sparseCase);
  return estimatesOver(HISTORIES, estimator, {
    ...waterCase,
    ...sparseCase,
  }).map((estimates, i) => largestAbsolute(differences(estimates, plain[i])));
}

function shown(value: number): string {
  return value === Infinity ? 'never' : value.toFixed(1);
}

function line(cells: readonly string[]): string {
  return cells
    .map((cell, i) =>
      i < 2 ? cell.padEnd(i === 0 ? 34 : 26) : cell.padStart(i === 2 ? 6 : 15),
    )
    .join(' ');
}
