import { addDays } from '../expenditure/day';
import type { ExportDay } from '../history-import/export-reader';
import { dailySeries, startingKcal, toEngineDays } from './daily-series';
import { toExportDays } from './testing/made-up-export';

const START_DATE = '2025-01-01';

/** Days in a row, 75 kg and 2,300 kcal unless changed. */
function exportOf(
  count: number,
  changes: Readonly<Record<number, Partial<ExportDay>>> = {},
): ExportDay[] {
  const days = Array.from({ length: count }, (_, i) => ({
    date: addDays(START_DATE, i),
    scaleWeightKg: 75,
    intakeKcal: 2300,
  }));
  return toExportDays(days, 2500).map((day, i) => ({ ...day, ...changes[i] }));
}

function usableIntake(days: readonly ExportDay[]): (number | null)[] {
  return toEngineDays(days).map((day) => day.intakeKcal);
}

describe('toEngineDays', () => {
  it('keeps the intake of a day marked fully logged or not marked at all', () => {
    const days = exportOf(3, { 1: { partlyLogged: null } });
    expect(usableIntake(days)).toEqual([2300, 2300, null]);
  });

  it.each<[string, Partial<ExportDay>]>([
    ['0 calories', { intakeKcal: 0 }],
    ['a partly logged day', { partlyLogged: true }],
    ['a missing value', { intakeKcal: null }],
  ])('leaves out %s and keeps its weigh-in', (_case, change) => {
    const days = exportOf(4, { 1: change });
    expect(usableIntake(days)).toEqual([2300, null, 2300, null]);
    expect(toEngineDays(days)[1].scaleWeightKg).toBe(75);
  });

  it('leaves out the intake of the last day, which is today', () => {
    expect(toEngineDays(exportOf(2))[1]).toEqual({
      date: '2025-01-02',
      scaleWeightKg: 75,
      intakeKcal: null,
    });
  });

  it('sorts the days and fills the dates the file skips', () => {
    const [first, , , fourth] = exportOf(4);
    expect(toEngineDays([fourth, first])).toEqual([
      { date: '2025-01-01', scaleWeightKg: 75, intakeKcal: 2300 },
      { date: '2025-01-02', scaleWeightKg: null, intakeKcal: null },
      { date: '2025-01-03', scaleWeightKg: null, intakeKcal: null },
      { date: '2025-01-04', scaleWeightKg: 75, intakeKcal: null },
    ]);
  });
});

describe('startingKcal', () => {
  it("is the app's figure on the first day that has one", () => {
    const days = exportOf(3, {
      0: { otherAppExpenditureKcal: null },
      1: { otherAppExpenditureKcal: 2650 },
    });
    expect(startingKcal(days)).toBe(2650);
  });

  it('says so when no day has one', () => {
    expect(() => startingKcal([])).toThrow('no expenditure to start from');
  });
});

describe('dailySeries', () => {
  it('starts both methods from the starting figure', () => {
    const [first] = dailySeries(exportOf(5));
    expect(first).toMatchObject({
      date: START_DATE,
      trendKg: 75,
      filterKcal: 2500,
      windowKcal: 2500,
      appKcal: 2500,
      holding: true,
    });
  });

  // Today is never usable, so it doesn't count as a fourth day without intake.
  it('does not hold on the last day of the file with 3 of the 7 days before it unusable', () => {
    const days = dailySeries(
      exportOf(12, {
        8: { intakeKcal: 0 },
        9: { partlyLogged: true },
        10: { intakeKcal: null },
      }),
    );
    expect(days[11].holding).toBe(false);
  });
});
