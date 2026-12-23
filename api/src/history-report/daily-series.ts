import { addDays, type CalendarDate, type DayInput } from '../expenditure/day';
import { estimateExpenditure } from '../expenditure/expenditure-filter';
import { estimateByMovingWindow } from '../expenditure/moving-window';
import { trendWeight } from '../expenditure/trend-weight';
import type { ExportDay } from '../history-import/export-reader';

/** One calendar day of the report. `null` means there is no value. */
export interface ReportDay {
  readonly date: CalendarDate;
  readonly scaleWeightKg: number | null;
  readonly trendKg: number | null;
  readonly appTrendKg: number | null;
  /** Usable intake only. */
  readonly intakeKcal: number | null;
  readonly filterKcal: number;
  readonly lowKcal: number;
  readonly highKcal: number;
  readonly holding: boolean;
  readonly windowKcal: number;
  readonly appKcal: number | null;
}

/**
 * The export as the engine takes it: every calendar day from the first to the
 * last, in order. Intake is usable when the file has it, it is above 0, the day
 * is not marked partly logged, and it is not the last day of the file, which
 * counts as today. Taking a 0 for a missing value is this report's own reading:
 * (draft — Ivan to confirm)
 */
export function toEngineDays(exportDays: readonly ExportDay[]): DayInput[] {
  const days = calendarDays(exportDays);
  return days.map(({ date, scaleWeightKg, intakeKcal, partlyLogged }, i) => {
    const usable =
      intakeKcal !== null &&
      intakeKcal > 0 &&
      partlyLogged !== true &&
      i < days.length - 1;
    return { date, scaleWeightKg, intakeKcal: usable ? intakeKcal : null };
  });
}

/**
 * What the user would have typed to start: the other app's expenditure on the
 * first day that has one. (draft — Ivan to confirm)
 */
export function startingKcal(exportDays: readonly ExportDay[]): number {
  const kcal = calendarDays(exportDays).find(
    (day) => day.otherAppExpenditureKcal !== null,
  )?.otherAppExpenditureKcal;
  if (kcal === undefined || kcal === null) {
    throw new Error('The export has no expenditure to start from.');
  }
  return kcal;
}

/** Every method's figure for every calendar day of the export. */
export function dailySeries(exportDays: readonly ExportDay[]): ReportDay[] {
  const start = { startKcal: startingKcal(exportDays) };
  const input = toEngineDays(exportDays);
  const trend = trendWeight(input);
  const filter = estimateExpenditure(input, start);
  const movingWindow = estimateByMovingWindow(input, start);
  return calendarDays(exportDays).map((day, i) => ({
    date: day.date,
    scaleWeightKg: day.scaleWeightKg,
    trendKg: trend[i],
    appTrendKg: day.otherAppTrendWeightKg,
    intakeKcal: input[i].intakeKcal,
    filterKcal: filter[i].estimateKcal,
    lowKcal: filter[i].lowKcal,
    highKcal: filter[i].highKcal,
    holding: filter[i].holding,
    windowKcal: movingWindow[i],
    appKcal: day.otherAppExpenditureKcal,
  }));
}

/** The days in date order, with an empty one for each date the file skips. */
function calendarDays(exportDays: readonly ExportDay[]): ExportDay[] {
  if (exportDays.length === 0) {
    return [];
  }
  const byDate = new Map(exportDays.map((day) => [day.date, day]));
  const dates = [...byDate.keys()].sort();
  const last = dates[dates.length - 1];
  const days: ExportDay[] = [];
  for (let date = dates[0]; date <= last; date = addDays(date, 1)) {
    days.push(byDate.get(date) ?? { date, ...EMPTY });
  }
  return days;
}

const EMPTY: Omit<ExportDay, 'date'> = {
  scaleWeightKg: null,
  intakeKcal: null,
  proteinG: null,
  fatG: null,
  carbsG: null,
  otherAppExpenditureKcal: null,
  otherAppTrendWeightKg: null,
  partlyLogged: null,
};
