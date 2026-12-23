import readXlsxFile, { readSheet } from 'read-excel-file/node';
import {
  buildExport,
  buildFullExport,
  QUICK_EXPORT_COLUMNS,
} from './export-fixture';

describe('buildExport', () => {
  const file = buildExport({
    rows: [
      { Date: { serial: 46023 }, Expenditure: 2500.5, Steps: 'a < b & c' },
    ],
  });

  it('builds a workbook with Quick Export first', async () => {
    const [header, row] = await readSheet(file, 1);

    expect(header).toEqual(QUICK_EXPORT_COLUMNS);
    expect(row.slice(0, 4)).toEqual([
      new Date('2026-01-01T00:00:00Z'),
      2500.5,
      null,
      null,
    ]);
    expect(row[QUICK_EXPORT_COLUMNS.indexOf('Steps')]).toBe('a < b & c');
  });

  it('puts Food Log second', async () => {
    const [header] = await readSheet(file, 2);

    expect(header).toContain('Food Name');
    expect(await readSheet(file, 'Food Log')).toHaveLength(2);
  });
});

describe('buildFullExport', () => {
  it('builds a workbook with a sheet per series', async () => {
    const sheets = await readXlsxFile(
      buildFullExport({
        rows: {
          'Scale Weight': [{ Date: { serial: 46023 }, 'Weight (kg)': 70.6 }],
          'Partial Logging': [{ Date: '01/01/2026', 'Partial Logging': 'No' }],
        },
        without: ['Expenditure'],
      }),
    );

    expect(sheets.map(({ sheet }) => sheet)).toEqual([
      'Steps',
      'Calories & Macros',
      'Scale Weight',
      'Weight Trend',
      'Partial Logging',
    ]);
    expect(sheets[2].data).toEqual([
      ['Date', 'Weight (kg)', 'Fat Percent'],
      [new Date('2026-01-01T00:00:00Z'), 70.6, null],
    ]);
    expect(sheets[4].data).toEqual([
      ['Date', 'Partial Logging'],
      ['01/01/2026', 'No'],
    ]);
  });
});
