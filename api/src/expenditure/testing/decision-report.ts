import { estimateExpenditure } from '../expenditure-filter';
import type { HistoryOptions } from './history-generator';
import {
  constantCase,
  DAY_29,
  estimatesOver,
  EVENT_DAY,
  GAP_LAST_DAY,
  gapCase,
  halfCase,
  HISTORIES,
  historyOf,
  LIMITS,
  RETURN_HISTORIES,
  seeds,
  startedAt,
  STARTS,
  STEP,
  stepCase,
  TRUE_KCAL,
  waterCase,
  type Method,
} from './judged-cases';
import {
  differences,
  mean,
  meanAbsolute,
  median,
  type Estimator,
} from './measures';

/** What Ivan needs to decide about the targets of ADR 0002 that aren't met. */

const DAY_61 = 60;
const DAY_COUNT = 120;

const twoInSevenCase: Partial<HistoryOptions> = {
  removeIntake: { kind: 'random', fraction: 0.3 },
};
/** Leaves weigh-ins on about 3 days in 7. */
const sparseWeighIns: Partial<HistoryOptions> = {
  removeWeighIns: { kind: 'random', fraction: 0.57 },
};

type Methods = readonly (readonly [string, Method])[];

interface Row {
  readonly name: string;
  /** One value for each history, or one for all of them together. */
  readonly measure: (estimator: Estimator) => readonly number[];
  readonly percent?: boolean;
}

export function decisionReport(methods: Methods): string {
  const lines = [
    'For the decision',
    '================',
    'In kcal unless a row says otherwise. mean, median, worst: over the single histories.',
    'A row with one value has one for all its histories together.',
    'The error is the mean absolute distance from true expenditure.',
    'Every figure here is with the shift rule. This script does not print the figures without',
    'it, and they cannot be reproduced from the repository: they came from a scratch copy of',
    'the filter with the rule taken out, which is not part of it.',
  ];
  for (const [start, startKcal] of STARTS) {
    lines.push(
      '',
      `Started ${start} (${startKcal} kcal)`,
      ...section(
        'Water, -2 kg over 3 days from day 60 and staying, 100 histories',
        waterRows(),
        methods,
        startKcal,
      ),
      ...section(
        'Step to 2,800, 100 histories',
        stepRows(),
        methods,
        startKcal,
      ),
      ...section(
        'Return after 10 days without weigh-ins, 20 histories',
        returnRows(),
        methods,
        startKcal,
      ),
      ...section(
        'Weigh-ins on about 3 days in 7, 100 histories',
        sparseRows(),
        methods,
        startKcal,
      ),
      ...missingIntake(methods, startKcal),
    );
  }
  lines.push(
    '',
    `Started at the truth (${TRUE_KCAL} kcal)`,
    ...missingIntake(methods, TRUE_KCAL),
  );
  return lines.join('\n');
}

function waterRows(): Row[] {
  const after = (days: number): Row => ({
    name: `${days} days after it began, from the run without it`,
    measure: (estimator) =>
      moved(estimator, 100, waterCase).map((values) =>
        Math.abs(values[EVENT_DAY + days]),
      ),
  });
  const errorIn = (name: string, changes: Partial<HistoryOptions>): Row => ({
    name,
    measure: errorOver(100, changes, EVENT_DAY, EVENT_DAY + 30),
  });
  return [
    {
      name: `days ${LIMITS.water} or more from the run without it (days)`,
      measure: (estimator) =>
        moved(estimator, 100, waterCase).map(
          (values) =>
            values.filter((value) => Math.abs(value) >= LIMITS.water).length,
        ),
    },
    after(14),
    after(21),
    errorIn('error over its first 30 days', waterCase),
    errorIn('error over the same days without it', constantCase),
  ];
}

function stepRows(): Row[] {
  return [21, 28].map((days) => ({
    name: `histories within ${LIMITS.step} on day ${days} after the step`,
    percent: true,
    measure: (estimator) => [
      mean(
        estimatesOver(HISTORIES, estimator, stepCase).map((estimates) =>
          Math.abs(estimates[EVENT_DAY + days] - STEP.newKcal) < LIMITS.step
            ? 1
            : 0,
        ),
      ),
    ],
  }));
}

function returnRows(): Row[] {
  return [
    {
      name: 'change from the last day of the gap to the 7th day back',
      measure: (estimator) =>
        estimatesOver(RETURN_HISTORIES, estimator, gapCase).map((estimates) =>
          Math.abs(estimates[GAP_LAST_DAY + 7] - estimates[GAP_LAST_DAY]),
        ),
    },
  ];
}

function sparseRows(): Row[] {
  const onDay21 = (estimator: Estimator) =>
    estimatesOver(HISTORIES, estimator, { ...stepCase, ...sparseWeighIns }).map(
      (estimates) => estimates[EVENT_DAY + 21] - STEP.newKcal,
    );
  return [
    {
      name: 'constant case: error, days 29-120',
      measure: errorOver(100, sparseWeighIns, DAY_29, DAY_COUNT),
    },
    {
      name: 'step: distance of the mean estimate on day 21',
      measure: (estimator) => [Math.abs(mean(onDay21(estimator)))],
    },
    {
      name: 'step: distance of each history on day 21',
      measure: (estimator) => onDay21(estimator).map(Math.abs),
    },
  ];
}

function missingIntake(methods: Methods, startKcal: number): string[] {
  const cases = [
    ['Half the intake removed', halfCase],
    ['About 2 intake days in 7 removed', twoInSevenCase],
  ] as const;
  return cases.flatMap(([name, changes]) => [
    ...[10, 100].flatMap((count) =>
      section(
        `${name}, ${count} histories`,
        intakeRows(count, changes),
        methods,
        startKcal,
      ),
    ),
    ...methods.map(([method, estimate]) => {
      const values = fromFullData(startedAt(estimate, startKcal), 10, changes);
      const shown = values.map((value) => value.toFixed(0)).join(', ');
      return `  from the full-data run, seeds 1 to 10, ${method}: ${shown}`;
    }),
    `  days holding, 100 histories, Filter: ${percent(holdingShare(100, changes))}`,
  ]);
}

function intakeRows(count: number, changes: Partial<HistoryOptions>): Row[] {
  const errors = (from: number, days: string): Row[] => [
    {
      name: `error with days removed, days ${days}`,
      measure: errorOver(count, changes, from, DAY_COUNT),
    },
    {
      name: `error with full data, days ${days}`,
      measure: errorOver(count, constantCase, from, DAY_COUNT),
    },
  ];
  return [
    {
      name: 'from the full-data run, days 29-120',
      measure: (estimator) => fromFullData(estimator, count, changes),
    },
    ...errors(DAY_29, '29-120'),
    ...errors(DAY_61, '61-120'),
  ];
}

/** Each history minus the same seed with nothing changed, day by day. */
function moved(
  estimator: Estimator,
  count: number,
  changes: Partial<HistoryOptions>,
): number[][] {
  const plain = estimatesOver(count, estimator, constantCase);
  return estimatesOver(count, estimator, changes).map((estimates, i) =>
    differences(estimates, plain[i]),
  );
}

function fromFullData(
  estimator: Estimator,
  count: number,
  changes: Partial<HistoryOptions>,
): number[] {
  return moved(estimator, count, changes).map((values) =>
    meanAbsolute(values.slice(DAY_29)),
  );
}

/** For histories whose true expenditure stays at 2,500. */
function errorOver(
  count: number,
  changes: Partial<HistoryOptions>,
  from: number,
  end: number,
): Row['measure'] {
  return (estimator) =>
    estimatesOver(count, estimator, changes).map((estimates) =>
      meanAbsolute(estimates.slice(from, end).map((kcal) => kcal - TRUE_KCAL)),
    );
}

/** Holding depends on what is logged and not on the starting figure. */
function holdingShare(count: number, changes: Partial<HistoryOptions>): number {
  return mean(
    seeds(count)
      .map((seed) =>
        estimateExpenditure(historyOf(seed, changes).days, {
          startKcal: TRUE_KCAL,
        }).map((day) => (day.holding ? 1 : 0)),
      )
      .flat(),
  );
}

function section(
  title: string,
  rows: readonly Row[],
  methods: Methods,
  startKcal: number,
): string[] {
  return [
    '',
    line([title, ...methods.flatMap(([name]) => [name, '', ''])]),
    line(['', ...methods.flatMap(() => ['mean', 'median', 'worst'])]),
    ...rows.map(({ name, measure, percent: asPercent }) => {
      const cells = methods.flatMap(([, method]) => {
        const values = measure(startedAt(method, startKcal));
        if (values.length === 1) {
          const [value] = values;
          return [asPercent ? percent(value) : value.toFixed(1), '', ''];
        }
        return [mean(values), median(values), Math.max(...values)].map(
          (value) => value.toFixed(1),
        );
      });
      return line([`  ${name}`, ...cells]);
    }),
  ];
}

function percent(share: number): string {
  return `${(100 * share).toFixed(0)}%`;
}

function line(cells: readonly string[]): string {
  return cells
    .map((cell, i) =>
      i === 0 ? cell.padEnd(64) : cell.padStart(i === 4 ? 15 : 8),
    )
    .join(' ')
    .trimEnd();
}
