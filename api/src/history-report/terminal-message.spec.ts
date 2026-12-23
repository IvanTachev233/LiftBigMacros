import { readExport } from '../history-import/export-reader';
import {
  buildExport,
  buildFullExport,
} from '../history-import/testing/export-fixture';
import { startingKcal } from './daily-series';
import { buildHistoryReport } from './history-report';
import { terminalMessage } from './terminal-message';
import { toExportDays } from './testing/made-up-export';

async function messageFor(file: Buffer): Promise<string> {
  const error: unknown = await readExport(file).then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(Error);
  return terminalMessage(error);
}

describe('terminalMessage', () => {
  it('keeps the place of a wrong cell and drops its text', async () => {
    const quick = buildExport({
      rows: [{ Date: '2025-01-01', 'Weight (kg)': '71.3 kg' }],
    });
    expect(await messageFor(quick)).toBe(
      'Row 2, column "Weight (kg)": the cell can\'t be read.',
    );
    const full = buildFullExport({
      rows: { 'Scale Weight': [{ Date: '71.3: row 5', 'Weight (kg)': 70 }] },
    });
    expect(await messageFor(full)).toBe(
      'Sheet "Scale Weight", row 2, column "Date": the cell can\'t be read.',
    );
  });

  it('keeps a message about a missing sheet', async () => {
    const file = buildFullExport({ without: ['Expenditure'] });
    expect(await messageFor(file)).toContain('no "Expenditure" sheet');
  });

  it("drops the figure from the engine's own error", () => {
    const days = toExportDays(
      [{ date: '2025-01-01', scaleWeightKg: 75, intakeKcal: 2300 }],
      -2471,
    );
    expect(startingKcal(days)).toBe(-2471);
    let caught: unknown;
    try {
      buildHistoryReport(days);
    } catch (error) {
      caught = error;
    }
    expect((caught as Error).message).toContain('-2471');
    expect(terminalMessage(caught)).toBe(
      'The export has a value that the engine does not take.',
    );
  });

  it('keeps any other message', () => {
    expect(terminalMessage(new Error('Already there'))).toBe('Already there');
  });
});
