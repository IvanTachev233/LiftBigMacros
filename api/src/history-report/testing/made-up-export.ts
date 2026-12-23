import type { DayInput } from '../../expenditure/day';
import type { ExportDay } from '../../history-import/export-reader';
import {
  buildFullExport,
  type FixtureCell,
} from '../../history-import/testing/export-fixture';

/** Engine days as the export would hold them, with nothing partly logged. */
export function toExportDays(
  days: readonly DayInput[],
  appKcal: number | null,
): ExportDay[] {
  return days.map((day) => ({
    ...day,
    proteinG: null,
    fatG: null,
    carbsG: null,
    otherAppExpenditureKcal: appKcal,
    otherAppTrendWeightKg: day.scaleWeightKg,
    partlyLogged: false,
  }));
}

/** Export days as a full export file. A day without a value has no row for it. */
export function toExportFile(days: readonly ExportDay[]): Buffer {
  const rowsOf = (column: string, valueOf: (day: ExportDay) => FixtureCell) =>
    days
      .filter((day) => valueOf(day) !== null)
      .map((day) => ({
        Date: day.date.split('-').reverse().join('/'),
        [column]: valueOf(day),
      }));
  return buildFullExport({
    rows: {
      'Calories & Macros': rowsOf('Calories (kcal)', (day) => day.intakeKcal),
      'Scale Weight': rowsOf('Weight (kg)', (day) => day.scaleWeightKg),
      'Weight Trend': rowsOf(
        'Trend Weight (kg)',
        (day) => day.otherAppTrendWeightKg,
      ),
      Expenditure: rowsOf('Expenditure', (day) => day.otherAppExpenditureKcal),
      'Partial Logging': rowsOf('Partial Logging', (day) =>
        day.partlyLogged ? 'Yes' : 'No',
      ),
    },
  });
}
