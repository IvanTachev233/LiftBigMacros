import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExportLayoutError, readExport } from './export-reader';
import {
  buildExport,
  buildFullExport,
  QUICK_EXPORT_COLUMNS,
  type ExportFixture,
  type FixtureRow,
} from './testing/export-fixture';

// Excel's day count: 46023 is 1 January 2026.
const JAN_1 = { serial: 46023 };
const JAN_2 = { serial: 46024 };
const JAN_3 = { serial: 46025 };

/** A made-up day with a different number in every column. */
const FULL_ROW: FixtureRow = {
  Date: JAN_1,
  Expenditure: 2511.5,
  'Trend Weight (kg)': 70.25,
  'Weight (kg)': 70.6,
  'Calories (kcal)': 2205,
  'Protein (g)': 141.5,
  'Fat (g)': 72.3,
  'Carbs (g)': 233.1,
  'Target Calories (kcal)': 2300,
  'Target Protein (g)': 150,
  'Target Fat (g)': 75,
  'Target Carbs (g)': 240,
  Steps: 8000,
  'Alcohol (g)': 1,
  'Fiber (g)': 31,
  'Sodium (mg)': 1900,
};

const FULL_DAY = {
  date: '2026-01-01',
  scaleWeightKg: 70.6,
  intakeKcal: 2205,
  proteinG: 141.5,
  fatG: 72.3,
  carbsG: 233.1,
  otherAppExpenditureKcal: 2511.5,
  otherAppTrendWeightKg: 70.25,
  partlyLogged: null,
};

const NUMBER_COLUMNS = [
  ['Weight (kg)', 'scaleWeightKg'],
  ['Calories (kcal)', 'intakeKcal'],
  ['Protein (g)', 'proteinG'],
  ['Fat (g)', 'fatG'],
  ['Carbs (g)', 'carbsG'],
  ['Expenditure', 'otherAppExpenditureKcal'],
  ['Trend Weight (kg)', 'otherAppTrendWeightKg'],
] as const;

/** What a process in the time zone reads: its offset and the days' dates. */
function readInTimeZone(timeZone: string, file: Buffer): string {
  const script = `
          const { readExport } = require(${JSON.stringify(join(__dirname, 'export-reader.ts'))});
          const file = Buffer.from(${JSON.stringify(file.toString('base64'))}, 'base64');
          readExport(file).then((days) => console.log(JSON.stringify({
            offsetMinutes: new Date(Date.UTC(2026, 0, 1)).getTimezoneOffset(),
            dates: days.map((day) => day.date),
          })));`;
  return execFileSync(
    process.execPath,
    ['-r', 'ts-node/register/transpile-only', '-e', script],
    { env: { ...process.env, TZ: timeZone }, encoding: 'utf8' },
  );
}

/** The error for a file that must not read. */
async function layoutError(fixture: ExportFixture): Promise<ExportLayoutError> {
  const outcome: unknown = await readExport(buildExport(fixture)).catch(
    (error: unknown) => error,
  );
  expect(outcome).toBeInstanceOf(ExportLayoutError);
  return outcome as ExportLayoutError;
}

describe('readExport', () => {
  it('reads all eight columns of a filled row', async () => {
    const days = await readExport(buildExport({ rows: [FULL_ROW] }));

    expect(days).toEqual([FULL_DAY]);
  });

  it('returns one day per row, in file order', async () => {
    const days = await readExport(
      buildExport({
        rows: [{ Date: JAN_2 }, { Date: JAN_1 }, { Date: JAN_3 }],
      }),
    );

    expect(days.map(({ date }) => date)).toEqual([
      '2026-01-02',
      '2026-01-01',
      '2026-01-03',
    ]);
  });

  it.each(NUMBER_COLUMNS)(
    'reads an empty %s cell as missing',
    async (column, field) => {
      const days = await readExport(
        buildExport({ rows: [{ ...FULL_ROW, [column]: null }] }),
      );

      expect(days).toEqual([{ ...FULL_DAY, [field]: null }]);
    },
  );

  it.each(NUMBER_COLUMNS)('keeps a 0 in %s as 0', async (column, field) => {
    const days = await readExport(
      buildExport({ rows: [{ ...FULL_ROW, [column]: 0 }] }),
    );

    expect(days).toEqual([{ ...FULL_DAY, [field]: 0 }]);
  });

  it('finds columns by header when they are reordered', async () => {
    const days = await readExport(
      buildExport({
        rows: [FULL_ROW],
        columns: [...QUICK_EXPORT_COLUMNS].reverse(),
      }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('ignores columns it does not need, whatever they hold', async () => {
    const days = await readExport(
      buildExport({
        rows: [{ ...FULL_ROW, 'New Column': 'some text', Steps: 'n/a' }],
        columns: ['New Column', ...QUICK_EXPORT_COLUMNS],
      }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('ignores a repeated header among the columns it does not need', async () => {
    const days = await readExport(
      buildExport({
        rows: [FULL_ROW],
        columns: [...QUICK_EXPORT_COLUMNS, 'Steps'],
      }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('skips empty rows at the end', async () => {
    const days = await readExport(buildExport({ rows: [FULL_ROW, {}, {}] }));

    expect(days).toEqual([FULL_DAY]);
  });

  it('reads a file with headers and no days as no days', async () => {
    await expect(readExport(buildExport({ rows: [] }))).resolves.toEqual([]);
  });

  describe('dates', () => {
    it.each([
      [46023, '2026-01-01'],
      [46053, '2026-01-31'],
      [46054, '2026-02-01'],
      [45351, '2024-02-29'],
      [45352, '2024-03-01'],
    ])('reads day count %d as %s', async (serial, expected) => {
      const days = await readExport(
        buildExport({ rows: [{ Date: { serial } }] }),
      );

      expect(days.map(({ date }) => date)).toEqual([expected]);
    });

    it('reads a date written as YYYY-MM-DD text', async () => {
      const days = await readExport(
        buildExport({ rows: [{ ...FULL_ROW, Date: '2026-01-01' }] }),
      );

      expect(days).toEqual([FULL_DAY]);
    });

    // A process reads its time zone from TZ when it starts, and Jest gives tests
    // a copy of process.env, so each zone gets a process of its own.
    it.each([
      ['Pacific/Apia', -780],
      ['America/Los_Angeles', 480],
    ])(
      'reads the same dates in %s',
      (timeZone, offsetMinutes) => {
        const file = buildExport({
          rows: [{ Date: JAN_1 }, { Date: { serial: 46054 } }],
        });
        const output = readInTimeZone(timeZone, file);

        expect(JSON.parse(output)).toEqual({
          offsetMinutes,
          dates: ['2026-01-01', '2026-02-01'],
        });
      },
      20_000,
    );

    it.each([
      ['Pacific/Apia', -780],
      ['America/Los_Angeles', 480],
    ])(
      'reads the same dates of a full export in %s, from cells and text',
      (timeZone, offsetMinutes) => {
        const file = buildFullExport({
          rows: {
            'Scale Weight': [{ Date: JAN_1, 'Weight (kg)': 70.6 }],
            'Partial Logging': [
              { Date: '01/02/2026', 'Partial Logging': 'No' },
            ],
          },
        });

        const output = readInTimeZone(timeZone, file);

        expect(JSON.parse(output)).toEqual({
          offsetMinutes,
          dates: ['2026-01-01', '2026-02-01'],
        });
      },
      20_000,
    );
  });

  describe('input', () => {
    let folder: string;

    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), 'export-reader-'));
    });

    afterEach(() => {
      rmSync(folder, { recursive: true });
    });

    it('reads the same days from a file path as from a buffer', async () => {
      const file = buildExport({ rows: [FULL_ROW, { Date: JAN_2 }] });
      const path = join(folder, 'export.xlsx');
      writeFileSync(path, file);

      const days = await readExport(path);

      expect(days).toHaveLength(2);
      expect(days).toEqual(await readExport(file));
    });

    it('says when the file at a path is a broken workbook', async () => {
      const path = join(folder, 'broken.xlsx');
      writeFileSync(
        path,
        buildExport({ rows: [FULL_ROW], truncated: 'xl/workbook.xml' }),
      );

      const reading = readExport(path);

      await expect(reading).rejects.toThrow(ExportLayoutError);
      await expect(reading).rejects.toThrow(
        'The file is not a readable .xlsx workbook.',
      );
    });

    it('keeps the system error of a file that is not there', async () => {
      const reading = readExport(join(folder, 'missing.xlsx'));

      await expect(reading).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(reading).rejects.not.toBeInstanceOf(ExportLayoutError);
    });

    it('keeps the system error of a path that cannot be read', async () => {
      await expect(readExport(folder)).rejects.toMatchObject({
        code: 'EISDIR',
      });
    });
  });

  describe('a wrong layout', () => {
    it('names the missing sheet and the sheets found', async () => {
      const { message } = await layoutError({ rows: [], quickExport: false });

      expect(message).toBe(
        'The file has no "Quick Export" sheet. Sheets found: "Food Log".',
      );
    });

    it.each(['Date', ...NUMBER_COLUMNS.map(([column]) => column)])(
      'names a missing %s column',
      async (missing) => {
        const { message } = await layoutError({
          rows: [FULL_ROW],
          columns: QUICK_EXPORT_COLUMNS.filter((name) => name !== missing),
        });

        expect(message).toBe(
          `Missing from the "Quick Export" sheet: column "${missing}".`,
        );
      },
    );

    it('names every missing column, a renamed one by its expected name', async () => {
      const { message } = await layoutError({
        rows: [FULL_ROW],
        columns: QUICK_EXPORT_COLUMNS.filter(
          (name) => name !== 'Weight (kg)',
        ).map((name) => (name === 'Fat (g)' ? 'Fat (oz)' : name)),
      });

      expect(message).toBe(
        'Missing from the "Quick Export" sheet: columns "Weight (kg)", "Fat (g)".',
      );
    });

    it.each(['Date', 'Weight (kg)'])(
      'names a needed %s column that is there twice',
      async (repeated) => {
        const { message } = await layoutError({
          rows: [FULL_ROW],
          columns: [...QUICK_EXPORT_COLUMNS, repeated],
        });

        expect(message).toBe(
          `More than once in the "Quick Export" sheet: column "${repeated}".`,
        );
      },
    );

    it.each(NUMBER_COLUMNS)(
      'names the row and column of text in %s',
      async (column) => {
        const { message } = await layoutError({
          rows: [FULL_ROW, { ...FULL_ROW, Date: JAN_2, [column]: 'n/a' }],
        });

        expect(message).toBe(
          `Row 3, column "${column}": expected a number, found "n/a".`,
        );
      },
    );

    it('names the row and column of a date where a number belongs', async () => {
      const { message } = await layoutError({
        rows: [{ ...FULL_ROW, 'Weight (kg)': JAN_1 }],
      });

      expect(message).toBe(
        'Row 2, column "Weight (kg)": expected a number, found a date.',
      );
    });

    it.each([
      ['text in another form', '02/01/2026', '"02/01/2026"'],
      ['text with a time', '2026-01-02 08:00', '"2026-01-02 08:00"'],
      ['text for a day that does not exist', '2026-02-30', '"2026-02-30"'],
      ['a number without a date style', 46024, '46024'],
      ['a day count beyond any date', { serial: 1e12 }, 'an impossible date'],
      ['a day count past the year 9999', { serial: 3e6 }, 'an impossible date'],
    ])('names the row of a date that is %s', async (_case, cell, found) => {
      const { message } = await layoutError({
        rows: [FULL_ROW, { ...FULL_ROW, Date: cell }],
      });

      expect(message).toBe(
        `Row 3, column "Date": expected a date, found ${found}.`,
      );
    });

    it('names a row with values and no date', async () => {
      const { message } = await layoutError({
        rows: [FULL_ROW, { ...FULL_ROW, Date: null }],
      });

      expect(message).toBe('Row 3, column "Date": the date is missing.');
    });

    it('counts an empty row in the middle as a row with no date', async () => {
      const { message } = await layoutError({
        rows: [FULL_ROW, {}, { Date: JAN_2 }],
      });

      expect(message).toBe('Row 3, column "Date": the date is missing.');
    });

    it('names both rows of a repeated date', async () => {
      const { message } = await layoutError({
        rows: [FULL_ROW, { Date: JAN_2 }, { Date: JAN_1 }],
      });

      expect(message).toBe(
        'Row 4, column "Date": 2026-01-01 is already on row 2.',
      );
    });

    it('finds a repeated date when one of the two is text', async () => {
      const { message } = await layoutError({
        rows: [{ Date: JAN_1 }, { Date: '2026-01-01' }],
      });

      expect(message).toBe(
        'Row 3, column "Date": 2026-01-01 is already on row 2.',
      );
    });

    it.each([
      ['40 characters whole', 'x'.repeat(40), `"${'x'.repeat(40)}"`],
      ['more than 40 characters cut', 'x'.repeat(41), `"${'x'.repeat(40)}…"`],
    ])('shows a wrong text of %s', async (_case, text, found) => {
      const inNumber = await layoutError({
        rows: [{ ...FULL_ROW, 'Fat (g)': text }],
      });
      const inDate = await layoutError({ rows: [{ ...FULL_ROW, Date: text }] });

      expect(inNumber.message).toBe(
        `Row 2, column "Fat (g)": expected a number, found ${found}.`,
      );
      expect(inDate.message).toBe(
        `Row 2, column "Date": expected a date, found ${found}.`,
      );
    });

    it.each(['xl/workbook.xml', 'xl/worksheets/sheet1.xml'] as const)(
      'says when %s inside the workbook is cut off',
      async (truncated) => {
        const { message, cause } = await layoutError({
          rows: [FULL_ROW],
          truncated,
        });

        expect(message).toBe('The file is not a readable .xlsx workbook.');
        expect(cause).toBeDefined();
      },
    );

    it('says when the file is not a workbook', async () => {
      const reading = readExport(Buffer.from('Date,Expenditure\n'));

      await expect(reading).rejects.toThrow(ExportLayoutError);
      await expect(reading).rejects.toThrow(
        'The file is not a readable .xlsx workbook.',
      );
    });
  });
});
