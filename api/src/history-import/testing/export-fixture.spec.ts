import { readSheet } from 'read-excel-file/node';
import { buildExport, QUICK_EXPORT_COLUMNS } from './export-fixture';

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
