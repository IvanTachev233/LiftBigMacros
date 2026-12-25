import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExportLayoutError, readExport, readFullExport } from './export-reader';
import {
  buildExport,
  buildFullExport,
  FULL_EXPORT_COLUMNS,
  type FixtureCell,
  type FixtureRow,
  type FullExportFixture,
  type FullExportSheet,
} from './testing/export-fixture';

// Excel's day count: 46023 is 1 January 2026.
const JAN_1 = { serial: 46023 };
const JAN_2 = { serial: 46024 };

/** A made-up day with a different number in every column. */
const FULL_ROWS = {
  'Calories & Macros': {
    Date: JAN_1,
    'Calories (kcal)': 2205,
    'Fat (g)': 72.3,
    'Carbs (g)': 233.1,
    'Protein (g)': 141.5,
  },
  'Scale Weight': { Date: JAN_1, 'Weight (kg)': 70.6 },
  'Weight Trend': { Date: JAN_1, 'Trend Weight (kg)': 70.25 },
  Expenditure: { Date: JAN_1, Expenditure: 2511.5 },
  'Partial Logging': { Date: '01/01/2026', 'Partial Logging': 'No' },
} as const satisfies Record<FullExportSheet, FixtureRow>;

const FULL_DAY = {
  date: '2026-01-01',
  scaleWeightKg: 70.6,
  intakeKcal: 2205,
  proteinG: 141.5,
  fatG: 72.3,
  carbsG: 233.1,
  otherAppExpenditureKcal: 2511.5,
  otherAppTrendWeightKg: 70.25,
  partlyLogged: false,
};

const EMPTY_DAY = {
  scaleWeightKg: null,
  intakeKcal: null,
  proteinG: null,
  fatG: null,
  carbsG: null,
  otherAppExpenditureKcal: null,
  otherAppTrendWeightKg: null,
  partlyLogged: null,
};

const SHEETS = Object.keys(FULL_EXPORT_COLUMNS) as FullExportSheet[];

const NUMBER_COLUMNS = [
  ['Calories & Macros', 'Calories (kcal)', 'intakeKcal'],
  ['Calories & Macros', 'Fat (g)', 'fatG'],
  ['Calories & Macros', 'Carbs (g)', 'carbsG'],
  ['Calories & Macros', 'Protein (g)', 'proteinG'],
  ['Scale Weight', 'Weight (kg)', 'scaleWeightKg'],
  ['Weight Trend', 'Trend Weight (kg)', 'otherAppTrendWeightKg'],
  ['Expenditure', 'Expenditure', 'otherAppExpenditureKcal'],
] as const;

const NEEDED_COLUMNS: readonly (readonly [FullExportSheet, string])[] = [
  ...SHEETS.map((sheet) => [sheet, 'Date'] as const),
  ...NUMBER_COLUMNS.map(([sheet, column]) => [sheet, column] as const),
  ['Partial Logging', 'Partial Logging'],
];

/** One row on every sheet, with some cells of one sheet's row replaced. */
function fullRows(
  sheet?: FullExportSheet,
  cells: FixtureRow = {},
): Record<FullExportSheet, FixtureRow[]> {
  const rows: Record<FullExportSheet, FixtureRow[]> = {
    'Calories & Macros': [FULL_ROWS['Calories & Macros']],
    'Scale Weight': [FULL_ROWS['Scale Weight']],
    'Weight Trend': [FULL_ROWS['Weight Trend']],
    Expenditure: [FULL_ROWS.Expenditure],
    'Partial Logging': [FULL_ROWS['Partial Logging']],
  };
  if (sheet) {
    rows[sheet] = [{ ...FULL_ROWS[sheet], ...cells }];
  }
  return rows;
}

/** The error for a file that must not read. */
async function layoutError(
  fixture: FullExportFixture,
): Promise<ExportLayoutError> {
  const outcome: unknown = await readExport(buildFullExport(fixture)).catch(
    (error: unknown) => error,
  );
  expect(outcome).toBeInstanceOf(ExportLayoutError);
  return outcome as ExportLayoutError;
}

describe("readExport on the app's full export", () => {
  it('reads every series of a day', async () => {
    const days = await readExport(buildFullExport({ rows: fullRows() }));

    expect(days).toEqual([FULL_DAY]);
  });

  it('joins the sheets by date, in date order', async () => {
    const days = await readExport(
      buildFullExport({
        rows: {
          'Calories & Macros': [
            { Date: { serial: 46026 }, 'Calories (kcal)': 1900 },
            { Date: JAN_1, 'Calories (kcal)': 2100 },
          ],
          'Scale Weight': [{ Date: JAN_2, 'Weight (kg)': 71 }],
          'Weight Trend': [
            { Date: JAN_1, 'Trend Weight (kg)': 70.5 },
            { Date: JAN_2, 'Trend Weight (kg)': 70.6 },
          ],
          Expenditure: [{ Date: JAN_1, Expenditure: 2400 }],
          'Partial Logging': [
            { Date: '03/01/2026', 'Partial Logging': 'Yes' },
            { Date: '01/01/2026', 'Partial Logging': 'No' },
          ],
        },
      }),
    );

    expect(days).toEqual([
      {
        ...EMPTY_DAY,
        date: '2026-01-01',
        intakeKcal: 2100,
        otherAppTrendWeightKg: 70.5,
        otherAppExpenditureKcal: 2400,
        partlyLogged: false,
      },
      {
        ...EMPTY_DAY,
        date: '2026-01-02',
        scaleWeightKg: 71,
        otherAppTrendWeightKg: 70.6,
      },
      { ...EMPTY_DAY, date: '2026-01-03', partlyLogged: true },
      { ...EMPTY_DAY, date: '2026-01-04', intakeKcal: 1900 },
    ]);
  });

  it.each([
    [
      'Calories & Macros',
      { intakeKcal: null, proteinG: null, fatG: null, carbsG: null },
    ],
    ['Scale Weight', { scaleWeightKg: null }],
    ['Weight Trend', { otherAppTrendWeightKg: null }],
    ['Expenditure', { otherAppExpenditureKcal: null }],
    ['Partial Logging', { partlyLogged: null }],
  ] as const)(
    'reads a day absent from the %s sheet as missing there',
    async (sheet, missing) => {
      const days = await readExport(
        buildFullExport({ rows: { ...fullRows(), [sheet]: [] } }),
      );

      expect(days).toEqual([{ ...FULL_DAY, ...missing }]);
    },
  );

  it.each(NUMBER_COLUMNS)(
    'reads an empty cell on %s, column %s, as missing',
    async (sheet, column, field) => {
      const days = await readExport(
        buildFullExport({ rows: fullRows(sheet, { [column]: null }) }),
      );

      expect(days).toEqual([{ ...FULL_DAY, [field]: null }]);
    },
  );

  it.each(NUMBER_COLUMNS)(
    'reads an Excel error on %s, column %s, as missing',
    async (sheet, column, field) => {
      const days = await readExport(
        buildFullExport({
          rows: fullRows(sheet, { [column]: { error: '#DIV/0!' } }),
        }),
      );

      expect(days).toEqual([{ ...FULL_DAY, [field]: null }]);
    },
  );

  it.each(NUMBER_COLUMNS)(
    'keeps a 0 on %s, column %s, as 0',
    async (sheet, column, field) => {
      const days = await readExport(
        buildFullExport({ rows: fullRows(sheet, { [column]: 0 }) }),
      );

      expect(days).toEqual([{ ...FULL_DAY, [field]: 0 }]);
    },
  );

  it.each([
    ['Yes', true],
    ['No', false],
    [null, null],
  ])('reads a partly logged cell of %j as %j', async (cell, partlyLogged) => {
    const days = await readExport(
      buildFullExport({
        rows: fullRows('Partial Logging', { 'Partial Logging': cell }),
      }),
    );

    expect(days).toEqual([{ ...FULL_DAY, partlyLogged }]);
  });

  it('finds columns by header when they are reordered', async () => {
    const columns = Object.fromEntries(
      SHEETS.map((sheet) => [sheet, [...FULL_EXPORT_COLUMNS[sheet]].reverse()]),
    );

    const days = await readExport(
      buildFullExport({ rows: fullRows(), columns }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('ignores a column it does not need, whatever it holds', async () => {
    const days = await readExport(
      buildFullExport({
        rows: fullRows('Scale Weight', { 'Fat Percent': 'n/a' }),
      }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('reads a file whose damaged sheet is one it does not need', async () => {
    // The first sheet is Steps.
    const days = await readExport(
      buildFullExport({
        rows: fullRows(),
        truncated: 'xl/worksheets/sheet1.xml',
      }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('skips empty rows at the end of a sheet', async () => {
    const days = await readExport(
      buildFullExport({
        rows: {
          ...fullRows(),
          'Scale Weight': [FULL_ROWS['Scale Weight'], {}, {}],
        },
      }),
    );

    expect(days).toEqual([FULL_DAY]);
  });

  it('reads sheets with headers and no days as no days', async () => {
    await expect(readExport(buildFullExport({}))).resolves.toEqual([]);
  });

  it('reads the same days from a file path as from a buffer', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'export-reader-'));
    try {
      const path = join(folder, 'export.xlsx');
      writeFileSync(path, buildFullExport({ rows: fullRows() }));

      await expect(readExport(path)).resolves.toEqual([FULL_DAY]);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  describe('dates', () => {
    it.each(SHEETS)(
      'reads a date cell and the same date as text alike on %s',
      async (sheet) => {
        // 2 January, so that reading the month first gives another date.
        const read = (Date: FixtureCell) =>
          readExport(
            buildFullExport({
              rows: { [sheet]: [{ ...FULL_ROWS[sheet], Date }] },
            }),
          );

        const fromCell = await read(JAN_2);
        const fromText = await read('02/01/2026');

        expect(fromCell.map(({ date }) => date)).toEqual(['2026-01-02']);
        expect(fromText).toEqual(fromCell);
      },
    );

    it.each([
      ['02/01/2026', '2026-01-02'],
      ['31/12/2025', '2025-12-31'],
      ['29/02/2024', '2024-02-29'],
    ])('reads %s day first, as %s', async (text, expected) => {
      const days = await readExport(
        buildFullExport({
          rows: {
            'Partial Logging': [{ Date: text, 'Partial Logging': 'No' }],
          },
        }),
      );

      expect(days.map(({ date }) => date)).toEqual([expected]);
    });

    it.each<[string, FixtureCell, string]>([
      ['text with month 13', '01/13/2026', '"01/13/2026"'],
      ['text for a day that does not exist', '30/02/2026', '"30/02/2026"'],
      ['text for 29 February in a common year', '29/02/2026', '"29/02/2026"'],
      ['text with the year first', '2026-01-02', '"2026-01-02"'],
      ['text without leading zeros', '2/1/2026', '"2/1/2026"'],
      ['text with a short year', '02/01/26', '"02/01/26"'],
      ['text with a time', '02/01/2026 08:00', '"02/01/2026 08:00"'],
      ['a number without a date style', 46024, '46024'],
      ['a day count beyond any date', { serial: 1e12 }, 'an impossible date'],
    ])('names the sheet and row of %s', async (_case, cell, found) => {
      const { message } = await layoutError({
        rows: {
          ...fullRows(),
          Expenditure: [
            FULL_ROWS.Expenditure,
            { Date: cell, Expenditure: 2500 },
          ],
        },
      });

      expect(message).toBe(
        `Sheet "Expenditure", row 3, column "Date": expected a date, found ${found}.`,
      );
    });

    it.each(SHEETS)('names a row with no date on %s', async (sheet) => {
      const { message } = await layoutError({
        rows: fullRows(sheet, { Date: null }),
      });

      expect(message).toBe(
        `Sheet "${sheet}", row 2, column "Date": the date is missing.`,
      );
    });

    it.each(SHEETS)(
      'names both rows of a repeated date on %s',
      async (sheet) => {
        const { message } = await layoutError({
          rows: {
            ...fullRows(),
            [sheet]: [
              { ...FULL_ROWS[sheet], Date: JAN_1 },
              { ...FULL_ROWS[sheet], Date: JAN_2 },
              { ...FULL_ROWS[sheet], Date: '01/01/2026' },
            ],
          },
        });

        expect(message).toBe(
          `Sheet "${sheet}", row 4, column "Date": 2026-01-01 is already on row 2.`,
        );
      },
    );
  });

  describe('which layout a file has', () => {
    it('reads the quick export when the file has both', async () => {
      const days = await readExport(
        buildFullExport({
          rows: fullRows(),
          quickExportRows: [{ Date: JAN_2, 'Weight (kg)': 71 }],
        }),
      );

      expect(days).toEqual([
        { ...EMPTY_DAY, date: '2026-01-02', scaleWeightKg: 71 },
      ]);
    });

    it('leaves the partly logged mark of a quick export empty', async () => {
      const days = await readExport(buildExport({ rows: [{ Date: JAN_1 }] }));

      expect(days).toEqual([{ ...EMPTY_DAY, date: '2026-01-01' }]);
    });

    it('names the quick export sheet when the file has neither', async () => {
      const { message } = await layoutError({ without: SHEETS });

      expect(message).toBe(
        'The file has no "Quick Export" sheet. Sheets found: "Steps".',
      );
    });

    it('names only the first ten sheets of a file with neither', async () => {
      const otherSheets = Array.from({ length: 11 }, (_, i) => `Other ${i}`);

      const { message } = await layoutError({ without: SHEETS, otherSheets });

      expect(message).toBe(
        'The file has no "Quick Export" sheet. Sheets found: "Steps", "Other 0", "Other 1", "Other 2", "Other 3", "Other 4", "Other 5", "Other 6", "Other 7", "Other 8" and 2 more.',
      );
    });

    it('cuts a long sheet name of a file with neither', async () => {
      const { message } = await layoutError({
        without: SHEETS,
        otherSheets: ['x'.repeat(41)],
      });

      expect(message).toBe(
        `The file has no "Quick Export" sheet. Sheets found: "Steps", "${'x'.repeat(40)}…".`,
      );
    });

    it('says so when the library does not list the sheets', async () => {
      jest.resetModules();
      jest.doMock('read-excel-file/node', () => {
        const library = jest.requireActual<
          typeof import('read-excel-file/node')
        >('read-excel-file/node');
        return {
          ...library,
          readSheet: (_input: Buffer, sheet: string) => {
            const error = new library.SheetNotFoundError(sheet, []);
            Reflect.deleteProperty(error, 'sheets');
            return Promise.reject(error);
          },
        };
      });
      try {
        // Loaded again, so that it gets the changed library.
        const reader =
          jest.requireActual<typeof import('./export-reader')>(
            './export-reader',
          );
        const reading = reader.readExport(buildFullExport({}));

        await expect(reading).rejects.toThrow(reader.ExportLayoutError);
        await expect(reading).rejects.toThrow(
          /^The file has no "Quick Export" sheet, and its other sheets could not be listed\.$/,
        );
      } finally {
        jest.dontMock('read-excel-file/node');
        jest.resetModules();
      }
    });
  });

  describe('a wrong layout', () => {
    it.each(SHEETS)('names a missing %s sheet', async (missing) => {
      const { message } = await layoutError({
        rows: fullRows(),
        without: [missing],
      });

      const found = SHEETS.filter((name) => name !== missing);
      expect(message).toBe(
        `The file has no "${missing}" sheet. Full export sheets found: ${found.map((name) => `"${name}"`).join(', ')}.`,
      );
    });

    it('names every missing sheet', async () => {
      const { message } = await layoutError({
        without: ['Scale Weight', 'Weight Trend', 'Partial Logging'],
      });

      expect(message).toBe(
        'The file has no "Scale Weight", "Weight Trend", "Partial Logging" sheets. Full export sheets found: "Calories & Macros", "Expenditure".',
      );
    });

    it.each(NEEDED_COLUMNS)(
      'names the sheet of a missing column: %s, %s',
      async (sheet, missing) => {
        const columns: readonly string[] = FULL_EXPORT_COLUMNS[sheet];

        const { message } = await layoutError({
          rows: fullRows(),
          columns: { [sheet]: columns.filter((name) => name !== missing) },
        });

        expect(message).toBe(
          `Missing from the "${sheet}" sheet: column "${missing}".`,
        );
      },
    );

    it('names every column of a sheet with nothing on it', async () => {
      const { message } = await layoutError({
        columns: { 'Weight Trend': [] },
      });

      expect(message).toBe(
        'Missing from the "Weight Trend" sheet: columns "Date", "Trend Weight (kg)".',
      );
    });

    it('names a needed column that is there twice', async () => {
      const { message } = await layoutError({
        rows: fullRows(),
        columns: { 'Scale Weight': ['Date', 'Weight (kg)', 'Weight (kg)'] },
      });

      expect(message).toBe(
        'More than once in the "Scale Weight" sheet: column "Weight (kg)".',
      );
    });

    it.each(NUMBER_COLUMNS)(
      'names the place of text on %s, column %s',
      async (sheet, column) => {
        const { message } = await layoutError({
          rows: fullRows(sheet, { [column]: 'n/a' }),
        });

        expect(message).toBe(
          `Sheet "${sheet}", row 2, column "${column}": expected a number, found "n/a".`,
        );
      },
    );

    it('names the place of a date where a number belongs', async () => {
      const { message } = await layoutError({
        rows: fullRows('Scale Weight', { 'Weight (kg)': JAN_1 }),
      });

      expect(message).toBe(
        'Sheet "Scale Weight", row 2, column "Weight (kg)": expected a number, found a date.',
      );
    });

    it.each<[FixtureCell, string]>([
      ['Maybe', '"Maybe"'],
      ['yes', '"yes"'],
      [1, '1'],
      [JAN_1, 'a date'],
    ])('names the place of a partly logged mark of %j', async (cell, found) => {
      const { message } = await layoutError({
        rows: fullRows('Partial Logging', { 'Partial Logging': cell }),
      });

      expect(message).toBe(
        `Sheet "Partial Logging", row 2, column "Partial Logging": expected "Yes" or "No", found ${found}.`,
      );
    });

    it('says when the workbook itself is cut off', async () => {
      const { message, cause } = await layoutError({
        rows: fullRows(),
        truncated: 'xl/workbook.xml',
      });

      expect(message).toBe('The file is not a readable .xlsx workbook.');
      expect(cause).toBeDefined();
    });

    it.each(SHEETS)('names a damaged %s sheet', async (sheet) => {
      const { message, cause } = await layoutError({
        rows: fullRows(),
        // Steps is sheet 1, then come the needed sheets.
        truncated: `xl/worksheets/sheet${SHEETS.indexOf(sheet) + 2}.xml`,
      });

      expect(message).toBe(`The file's "${sheet}" sheet is not readable.`);
      expect(cause).toBeDefined();
    });
  });
});

describe('readFullExport', () => {
  it('reads the days as readExport does', async () => {
    const file = buildFullExport({ rows: fullRows() });

    await expect(readFullExport(file)).resolves.toEqual([FULL_DAY]);
  });

  it('refuses the quick export, and says which export it needs', async () => {
    const reading = readFullExport(buildExport({ rows: [{ Date: JAN_1 }] }));

    await expect(reading).rejects.toThrow(ExportLayoutError);
    await expect(reading).rejects.toThrow(
      /^This is the quick export, with everything on one sheet\. The import needs the full export, with a sheet for each series\.$/,
    );
  });

  it('reads the full export when the file has both, with its marks', async () => {
    const file = buildFullExport({
      rows: fullRows(),
      quickExportRows: [{ Date: JAN_2, 'Weight (kg)': 71 }],
    });

    await expect(readFullExport(file)).resolves.toEqual([FULL_DAY]);
  });

  it('names the sheets a full export lacks, also next to a quick one', async () => {
    const reading = readFullExport(
      buildFullExport({ without: ['Partial Logging'], quickExportRows: [] }),
    );

    await expect(reading).rejects.toThrow(
      /^The file has no "Partial Logging" sheet\. Full export sheets found: /,
    );
  });

  it('names a sheet it needs when the file has neither layout', async () => {
    const reading = readFullExport(buildFullExport({ without: SHEETS }));

    await expect(reading).rejects.toThrow(
      /^The file has no "Calories & Macros" sheet\. Sheets found: "Steps"\.$/,
    );
  });

  it('says when the file is no workbook, or a cut-off one', async () => {
    const message = /^The file is not a readable \.xlsx workbook\.$/;

    await expect(readFullExport(Buffer.from('no workbook'))).rejects.toThrow(
      message,
    );
    await expect(
      readFullExport(buildFullExport({ truncated: 'xl/workbook.xml' })),
    ).rejects.toThrow(message);
  });
});
