import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateHistory } from '../expenditure/testing/history-generator';
import type { ExportDay } from '../history-import/export-reader';
import { buildHistoryReport } from './history-report';
import { toExportDays, toExportFile } from './testing/made-up-export';
import { writeHistoryReport } from './write-history-report';

const DAYS = 240;

/**
 * Eight made-up months from 1 October 2024: two weeks with nothing in January, a
 * partly logged day, a day with 0 calories, and an app that always says 2,400.
 */
function madeUpHistory(): ExportDay[] {
  const gap = { kind: 'range', firstDay: 100, lastDay: 113 } as const;
  const { days } = generateHistory({
    seed: 1,
    startDate: '2024-10-01',
    days: DAYS,
    startWeightKg: 75,
    expenditure: { kind: 'constant', kcal: 2500 },
    intake: { kind: 'constant', kcal: 2300, variationKcal: 400 },
    scaleNoiseKg: 1,
    removeIntake: gap,
    removeWeighIns: gap,
  });
  return toExportDays(days, 2400).map((day, i) => ({
    ...day,
    intakeKcal: i === 50 ? 0 : day.intakeKcal,
    partlyLogged: i === 60,
  }));
}

/** The cells of the first table row that starts with this. */
function rowOf(markdown: string, start: string): string[] {
  const row = markdown.split('\n').find((text) => text.startsWith(start)) ?? '';
  return row
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
}

function csvRows(csv: string): string[][] {
  return csv
    .trimEnd()
    .split('\n')
    .map((row) => row.split(','));
}

describe('buildHistoryReport', () => {
  const { markdown, csv } = buildHistoryReport(madeUpHistory());

  it('names the average difference over the last 91 days', () => {
    // Worked out again from the daily series, whose figures are rounded.
    const [header, ...rows] = csvRows(csv);
    const at = (name: string) => header.indexOf(name);
    const differences = rows
      .slice(-91)
      .filter((row) => row[at('holding')] === 'false')
      .map(
        (row) =>
          Number(row[at('filter_kcal')]) -
          Number(row[at('app_expenditure_kcal')]),
      );
    const average =
      differences.reduce((sum, value) => sum + value, 0) / differences.length;

    const named =
      /last 91 days the filter is on average (\d+) kcal (above|below)/;
    const [, kcal, direction] = named.exec(markdown) ?? [];
    expect(Math.abs(Number(kcal) - Math.abs(average))).toBeLessThanOrEqual(1);
    expect(direction).toBe(average < 0 ? 'below' : 'above');
    expect(rowOf(markdown, '| Last 91 days')[1]).toBe(`${differences.length}`);
  });

  it('leaves the causes of gaps for a person to write', () => {
    expect(markdown).toContain(
      '## Causes of gaps above 150 kcal\n\n<!-- To be written by hand. -->\n\n##',
    );
  });

  it('scores the four methods on the same forecasts', () => {
    const counts = [
      'Filter',
      'Moving window',
      'The other app',
      'Starting figure, never updated',
    ].map((name) => Number(rowOf(markdown, `| ${name} | 14 `)[2]));
    expect(counts[0]).toBeGreaterThan(10);
    expect(new Set(counts).size).toBe(1);
  });

  it('says under each forecast table how many do not overlap', () => {
    const lines = markdown.match(/^Forecasts that do not overlap at all: .*/gm);
    expect(lines).toHaveLength(2);
    const forecasts = rowOf(markdown, '| Filter | 14 ')[2];
    const [, separate, all] = /: (\d+) of the (\d+) at 14/.exec(lines![0])!;
    expect(all).toBe(forecasts);
    expect(Number(separate)).toBeGreaterThan(0);
    expect(Number(separate)).toBeLessThan(Number(forecasts));
  });

  it('says what favours a method in the forecast tables', () => {
    const [, stated] = markdown.split('## Rules and thresholds used');
    expect(stated).toContain('Nothing after the start day');
    expect(stated).toContain('That favours the filter');
    expect(stated).toContain('that favours the app');
  });

  it('groups by year, quarter and month', () => {
    // November has the 0 day (20th) and the partly logged one (30th).
    expect(rowOf(markdown, '| 2024-11 ')).toEqual([
      '2024-11',
      '30',
      '30',
      '28',
    ]);
    // The gap is from 9 to 22 January.
    expect(rowOf(markdown, '| 2025-01 ')).toEqual([
      '2025-01',
      '31',
      '17',
      '17',
    ]);
    for (const period of ['2024', '2025', '2024 Q4', '2025 Q1', '2025 Q2']) {
      expect(rowOf(markdown, `| ${period} |`)).toHaveLength(5);
    }
  });

  it('has one row in the series for each day, with blanks for missing values', () => {
    const [header, ...rows] = csvRows(csv);
    expect(header).toEqual([
      'date',
      'scale_weight_kg',
      'trend_kg',
      'app_trend_kg',
      'usable_intake_kcal',
      'filter_kcal',
      'filter_low_kcal',
      'filter_high_kcal',
      'holding',
      'moving_window_kcal',
      'app_expenditure_kcal',
    ]);
    expect(rows).toHaveLength(DAYS);
    expect(rows[105][0]).toBe('2025-01-14');
    expect(rows[105][1]).toBe('');
    expect(rows[50][4]).toBe('');
    expect(csv).not.toMatch(/NaN|Infinity|null|undefined/);
    expect(markdown).not.toMatch(/NaN|Infinity|null|undefined/);
  });

  it('says there is no figure when every recent day is holding', () => {
    const days = madeUpHistory().map((day, i) =>
      i < DAYS - 120 ? day : { ...day, intakeKcal: null },
    );
    expect(buildHistoryReport(days).markdown).toContain(
      '**No figure: in the last 91 days',
    );
  });
});

describe('writeHistoryReport', () => {
  let folder: string;
  let exportPath: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'macros-report-'));
    exportPath = join(folder, 'export.xlsx');
    await writeFile(exportPath, toExportFile(madeUpHistory()));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true });
  });

  it('reads the file and writes the report and the series next to it', async () => {
    const paths = await writeHistoryReport(exportPath);
    expect(paths).toEqual([
      join(folder, 'history-report.md'),
      join(folder, 'history-report.csv'),
    ]);
    const [markdown, csv] = await Promise.all(
      paths.map((path) => readFile(path, 'utf8')),
    );
    expect({ markdown, csv }).toEqual(buildHistoryReport(madeUpHistory()));
    expect(markdown.match(/^## .*/gm)).toEqual([
      '## The last three months against the other app',
      '## Causes of gaps above 150 kcal',
      '## Forecasts of trend weight',
      '## Difference from the other app',
      '## Days holding',
      '## What the history has, by month',
      '## Rules and thresholds used',
    ]);
  });

  it('writes to another folder when given one', async () => {
    const other = await mkdtemp(join(folder, 'other-'));
    await writeHistoryReport(exportPath, other);
    expect((await readdir(other)).sort()).toEqual([
      'history-report.csv',
      'history-report.md',
    ]);
  });

  it('does not replace a report, which may have notes in it', async () => {
    const [reportPath] = await writeHistoryReport(exportPath);
    await writeFile(reportPath, 'notes');
    await expect(writeHistoryReport(exportPath)).rejects.toThrow(
      'Already there',
    );
    expect(await readFile(reportPath, 'utf8')).toBe('notes');
  });

  describe('inside a git checkout', () => {
    let output: string;

    beforeEach(async () => {
      execFileSync('git', ['init', '--quiet', folder]);
      output = join(folder, 'reports');
      await mkdir(output);
    });

    it('refuses a folder that git does not ignore, and writes nothing', async () => {
      await expect(writeHistoryReport(exportPath, output)).rejects.toThrow(
        `Git does not ignore ${join(output, 'history-report.md')}`,
      );
      expect(await readdir(output)).toEqual([]);
    });

    it('refuses when git ignores only one of the two files', async () => {
      await writeFile(join(folder, '.gitignore'), 'history-report.md\n');
      await expect(writeHistoryReport(exportPath, output)).rejects.toThrow(
        `Git does not ignore ${join(output, 'history-report.csv')}`,
      );
      expect(await readdir(output)).toEqual([]);
    });

    it.each([
      ['the folder', 'reports/'],
      ['the two files', 'history-report.*'],
    ])('writes when git ignores %s', async (_case, rule) => {
      await writeFile(join(folder, '.gitignore'), `${rule}\n`);
      expect(await writeHistoryReport(exportPath, output)).toHaveLength(2);
      expect(await readdir(output)).toHaveLength(2);
    });

    it('writes when the machine has no git', async () => {
      const { PATH } = process.env;
      process.env.PATH = '';
      try {
        expect(await writeHistoryReport(exportPath, output)).toHaveLength(2);
      } finally {
        process.env.PATH = PATH;
      }
    });
  });
});
