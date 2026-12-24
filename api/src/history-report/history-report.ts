import { EXPENDITURE_ALGORITHM_VERSION } from '../expenditure/expenditure-filter';
import { MOVING_WINDOW_DAYS } from '../expenditure/moving-window';
import type { ExportDay } from '../history-import/export-reader';
import { averageOf, type Average } from './averages';
import { dailySeries, startingKcal, type ReportDay } from './daily-series';
import {
  countSeparate,
  END_DAYS,
  FORECAST_STEP_DAYS,
  LEAST_SHARE_OF_INTAKE,
  LEAST_WEIGH_INS_AT_AN_END,
  scoreForecasts,
  stretchesOf,
} from './forecast';

/** The last three months of the file. */
export const RECENT_DAYS = 91;
/** ADR 0002: a gap above this is looked into. */
export const GAP_LIMIT_KCAL = 150;
const HORIZONS_DAYS = [14, 28];

export interface HistoryReport {
  readonly markdown: string;
  /** One row for every calendar day. */
  readonly csv: string;
}

/**
 * The report of task M1f on a real history. It holds personal data:
 * `writeHistoryReport` refuses to write it where git would track it.
 */
export function buildHistoryReport(
  exportDays: readonly ExportDay[],
): HistoryReport {
  const days = dailySeries(exportDays);
  const startKcal = startingKcal(exportDays);
  const markdown = [
    '# Expenditure on the real history',
    `Algorithm version: ${EXPENDITURE_ALGORITHM_VERSION}. Days: ${days[0].date} to ${days[days.length - 1].date}, ${days.length} in all.`,
    ...threeMonths(days),
    '## Causes of gaps above 150 kcal',
    '<!-- To be written by hand. -->',
    ...forecasts(days, startKcal),
    ...differences(days),
    ...holdingShare(days),
    ...coverage(days),
    ...rules(exportDays, startKcal),
  ].join('\n\n');
  return { markdown: `${markdown}\n`, csv: toCsv(days) };
}

function threeMonths(days: readonly ReportDay[]): string[] {
  const recent = days.slice(-RECENT_DAYS);
  const settled = differenceFromApp(recent.filter((day) => !day.holding));
  const every = differenceFromApp(recent);
  return [
    '## The last three months against the other app',
    settled === null
      ? `**No figure: in the last ${recent.length} days there is no day with the app's figure on which the filter is not holding.**`
      : `**Over the last ${recent.length} days the filter is on average ${kcalApart(settled.mean)} the other app.** The mean absolute difference is ${settled.meanAbsolute.toFixed(0)} kcal. Both are over the ${settled.count} days on which the filter is not holding.`,
    ...(settled === null
      ? []
      : [
          `Above ${GAP_LIMIT_KCAL} kcal: the average difference, ${yesNo(Math.abs(settled.mean) > GAP_LIMIT_KCAL)}; the mean absolute difference, ${yesNo(settled.meanAbsolute > GAP_LIMIT_KCAL)}.`,
        ]),
    ...(every === null
      ? []
      : [
          `With the holding days included (${every.count} days), the filter is on average ${kcalApart(every.mean)} the app, and the mean absolute difference is ${every.meanAbsolute.toFixed(0)} kcal.`,
        ]),
  ];
}

function forecasts(days: readonly ReportDay[], startKcal: number): string[] {
  const methods: [string, (day: ReportDay) => number | null][] = [
    ['Filter', (day) => day.filterKcal],
    ['Moving window', (day) => day.windowKcal],
    ['The other app', (day) => day.appKcal],
    ['Starting figure, never updated', () => startKcal],
  ];
  const scores = (counts: (day: ReportDay) => boolean) => {
    // The same stretches for every method, or the scores can't be compared.
    const scored = HORIZONS_DAYS.map((length) => ({
      length,
      stretches: stretchesOf(days, length).filter(({ startDay }) => {
        const day = days[startDay];
        return day.appKcal !== null && counts(day);
      }),
    }));
    const rows = scored.flatMap(({ length, stretches }) =>
      methods.map(([name, figureOn]) => {
        const score = scoreForecasts(
          stretches,
          (startDay) => figureOn(days[startDay]) ?? NaN,
        );
        return [
          name,
          `${length}`,
          `${score?.stretches ?? 0}`,
          score?.biasKg.toFixed(2) ?? '',
          score?.absoluteKg.toFixed(2) ?? '',
          score?.biasKcal.toFixed(0) ?? '',
          score?.absoluteKcal.toFixed(0) ?? '',
        ];
      }),
    );
    const separate = scored
      .map(
        ({ length, stretches }) =>
          `${countSeparate(stretches)} of the ${stretches.length} at ${length} days ahead`,
      )
      .join(', ');
    return [
      table(
        [
          'Method',
          'Days ahead',
          'Forecasts',
          'Bias (kg)',
          'Mean absolute error (kg)',
          'Bias (kcal a day)',
          'Mean absolute error (kcal a day)',
        ],
        rows,
      ),
      `Forecasts that do not overlap at all: ${separate}. The others share days with these, so they add little evidence of their own.`,
    ];
  };
  return [
    '## Forecasts of trend weight',
    'The forecast is the intake of the days ahead minus the expenditure figure of the start day, at 7,700 kcal per kg. The error is the forecast minus the actual change of trend weight: above 0, more weight was forecast than came. Trend weight is smoothed and trails true weight, so no method can reach 0.',
    '### Where the filter is not holding on the start day',
    ...scores((day) => !day.holding),
    '### Every start day, with the figure the filter holds',
    ...scores(() => true),
  ];
}

function differences(days: readonly ReportDay[]): string[] {
  const settled = days.filter((day) => !day.holding);
  const rows = [
    ['Whole history', settled] as const,
    ...groupBy(settled, yearOf),
    ...groupBy(settled, quarterOf),
    [
      `Last ${RECENT_DAYS} days`,
      days.slice(-RECENT_DAYS).filter((day) => !day.holding),
    ] as const,
  ].map(([name, group]) => {
    const difference = differenceFromApp(group);
    return [
      name,
      `${difference?.count ?? 0}`,
      difference?.mean.toFixed(0) ?? '',
      difference?.meanAbsolute.toFixed(0) ?? '',
      difference === null
        ? ''
        : yesNo(Math.abs(difference.mean) > GAP_LIMIT_KCAL),
    ];
  });
  return [
    '## Difference from the other app',
    "The filter's estimate minus the app's figure, in kcal, on the days the filter is not holding.",
    table(
      [
        'Period',
        'Days',
        'Mean',
        'Mean absolute',
        `Mean beyond ${GAP_LIMIT_KCAL} either way`,
      ],
      rows,
    ),
  ];
}

function holdingShare(days: readonly ReportDay[]): string[] {
  return [
    '## Days holding',
    table(
      ['Year', 'Days', 'Holding', 'Share'],
      [...groupBy(days, yearOf)].map(([year, group]) => {
        const holding = group.filter((day) => day.holding).length;
        const share = `${((100 * holding) / group.length).toFixed(0)}%`;
        return [year, `${group.length}`, `${holding}`, share];
      }),
    ),
  ];
}

function coverage(days: readonly ReportDay[]): string[] {
  return [
    '## What the history has, by month',
    table(
      ['Month', 'Days', 'Weigh-ins', 'Days with usable intake'],
      [...groupBy(days, ({ date }) => date.slice(0, 7))].map(
        ([month, group]) => [
          month,
          `${group.length}`,
          `${group.filter((day) => day.scaleWeightKg !== null).length}`,
          `${group.filter((day) => day.intakeKcal !== null).length}`,
        ],
      ),
    ),
  ];
}

function rules(exportDays: readonly ExportDay[], startKcal: number): string[] {
  const zeroDays = exportDays.filter((day) => day.intakeKcal === 0).length;
  const partDays = exportDays.filter((day) => day.partlyLogged).length;
  const shortest = HORIZONS_DAYS.map(
    (length) => `${Math.ceil(length * LEAST_SHARE_OF_INTAKE)} of ${length}`,
  ).join(' or ');
  return [
    '## Rules and thresholds used',
    'All of these are drafts for Ivan to confirm, but for the 150 kcal and the holding rule.',
    [
      `- Usable intake: in the file, above 0, not marked partly logged, and not on the last day of the file. The file has ${zeroDays} days with 0 calories and ${partDays} marked partly logged.`,
      `- Starting figure: the app's expenditure on the first day that has one, ${startKcal.toFixed(0)} kcal. The filter and the moving window both start from it.`,
      `- Moving window: average intake of the last ${MOVING_WINDOW_DAYS} days minus the slope of scale weight times 7,700. It has no holding, and stays on its last figure when the window has too little.`,
      `- Forecasts start every ${FORECAST_STEP_DAYS} days and look ${HORIZONS_DAYS.join(' and ')} days ahead.`,
      '- Intake counts from the start day up to the day before the last, because a weigh-in comes before the food of its day.',
      `- A forecast is scored when at least ${shortest} days have usable intake, and there are at least ${LEAST_WEIGH_INS_AT_AN_END} weigh-ins in the ${END_DAYS} days up to the start day and up to the last day. Missing intake counts as the average of the stretch.`,
      '- Forecasts of all methods are scored on the same stretches.',
      "- Nothing after the start day goes into its figure. That day's own food goes into the moving window's average, although the day was not over at the weigh-in. The filter uses it only from the next day on.",
      '- The moving window takes a slope from as few as 2 weigh-ins and nothing bounds it, so where weigh-ins are thin it can swing far. That favours the filter in the forecast tables.',
      '- It is not known whether the other app revised its exported figures with later data. If it did, that favours the app in the forecast tables.',
      `- The last three months are the last ${RECENT_DAYS} calendar days of the file.`,
      `- A gap is above the limit when it is more than ${GAP_LIMIT_KCAL} kcal (ADR 0002).`,
      '- Holding: no usable intake on more than 3 of the 7 days before the day, or fewer than 2 weigh-ins in the 14 days up to and including it (Q22). That the 14 days include the day itself is a draft.',
    ].join('\n'),
  ];
}

function differenceFromApp(days: readonly ReportDay[]): Average | null {
  return averageOf(
    days.flatMap(({ filterKcal, appKcal }) =>
      appKcal === null ? [] : filterKcal - appKcal,
    ),
  );
}

function groupBy(
  days: readonly ReportDay[],
  keyOf: (day: ReportDay) => string,
): Map<string, ReportDay[]> {
  const groups = new Map<string, ReportDay[]>();
  for (const day of days) {
    const key = keyOf(day);
    groups.set(key, [...(groups.get(key) ?? []), day]);
  }
  return groups;
}

function yearOf({ date }: ReportDay): string {
  return date.slice(0, 4);
}

function quarterOf(day: ReportDay): string {
  const month = Number(day.date.slice(5, 7));
  return `${yearOf(day)} Q${Math.ceil(month / 3)}`;
}

function kcalApart(difference: number): string {
  const direction = difference < 0 ? 'below' : 'above';
  return `${Math.abs(difference).toFixed(0)} kcal ${direction}`;
}

function yesNo(value: boolean): string {
  return value ? 'yes' : 'no';
}

function table(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  return [headers, headers.map(() => '---'), ...rows]
    .map((cells) => `| ${cells.join(' | ')} |`)
    .join('\n');
}

const CSV_COLUMNS: readonly [string, (day: ReportDay) => string][] = [
  ['date', (day) => day.date],
  ['scale_weight_kg', (day) => decimals(day.scaleWeightKg, 2)],
  ['trend_kg', (day) => decimals(day.trendKg, 2)],
  ['app_trend_kg', (day) => decimals(day.appTrendKg, 2)],
  ['usable_intake_kcal', (day) => decimals(day.intakeKcal, 0)],
  ['filter_kcal', (day) => decimals(day.filterKcal, 0)],
  ['filter_low_kcal', (day) => decimals(day.lowKcal, 0)],
  ['filter_high_kcal', (day) => decimals(day.highKcal, 0)],
  ['holding', (day) => `${day.holding}`],
  ['moving_window_kcal', (day) => decimals(day.windowKcal, 0)],
  ['app_expenditure_kcal', (day) => decimals(day.appKcal, 0)],
];

function toCsv(days: readonly ReportDay[]): string {
  const rows = [
    CSV_COLUMNS.map(([name]) => name),
    ...days.map((day) => CSV_COLUMNS.map(([, cell]) => cell(day))),
  ];
  return rows.map((cells) => `${cells.join(',')}\n`).join('');
}

function decimals(value: number | null, digits: number): string {
  return value === null ? '' : value.toFixed(digits);
}
