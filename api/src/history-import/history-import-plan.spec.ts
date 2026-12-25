// The limits come from classes with decorators, which need it
import 'reflect-metadata';
import type { ExportDay } from './export-reader';
import {
  planHistoryImport,
  UnmarkedDays,
  type StoredHistory,
} from './history-import-plan';

const NOTHING_STORED: StoredHistory = {
  weighIns: new Map(),
  days: new Map(),
  loggedDates: new Set(),
};
const EMPTY = { added: 0, updated: 0, unchanged: 0, kept: 0, leftOut: [] };

/** A made-up day of the file, marked as logged in full */
const day = (values: Partial<ExportDay> = {}): ExportDay => ({
  date: '2026-01-01',
  scaleWeightKg: null,
  intakeKcal: 2000,
  proteinG: 120,
  fatG: 60,
  carbsG: 240,
  otherAppExpenditureKcal: 2511,
  otherAppTrendWeightKg: 70.2,
  partlyLogged: false,
  ...values,
});
const TOTAL = {
  kcal: 2000,
  proteinG: 120,
  fatG: 60,
  carbsG: 240,
  partlyLogged: false,
};
const weighIn = (scaleWeightKg: number, date = '2026-01-01') =>
  day({
    date,
    scaleWeightKg,
    intakeKcal: null,
    proteinG: null,
    fatG: null,
    carbsG: null,
  });

describe('planHistoryImport', () => {
  it('saves a weigh-in and a total, and nothing the other app worked out', () => {
    expect(
      planHistoryImport([day({ scaleWeightKg: 70.6 })], NOTHING_STORED),
    ).toEqual({
      weighIns: {
        ...EMPTY,
        added: 1,
        toSave: [{ date: '2026-01-01', weightKg: 70.6 }],
      },
      days: {
        ...EMPTY,
        added: 1,
        toSave: [{ date: '2026-01-01', ...TOTAL }],
      },
      unanswered: 0,
    });
  });

  it('saves nothing for a day without a value', () => {
    const { weighIns, days } = planHistoryImport(
      [
        day({ intakeKcal: null, proteinG: null, fatG: null, carbsG: null }),
        weighIn(70, '2026-01-02'),
      ],
      NOTHING_STORED,
    );

    expect(weighIns.toSave).toEqual([{ date: '2026-01-02', weightKg: 70 }]);
    expect(days).toEqual({ ...EMPTY, toSave: [] });
  });

  it('rounds to the one decimal place Macros keeps', () => {
    const { weighIns, days } = planHistoryImport(
      [day({ scaleWeightKg: 70.65, intakeKcal: 1999.96, fatG: 60.04 })],
      NOTHING_STORED,
    );

    expect(weighIns.toSave).toMatchObject([{ weightKg: 70.7 }]);
    expect(days.toSave).toMatchObject([{ kcal: 2000, fatG: 60 }]);
  });

  it('keeps a macro the file has no value for as missing', () => {
    const { days } = planHistoryImport(
      [day({ proteinG: null })],
      NOTHING_STORED,
    );

    expect(days.toSave).toMatchObject([{ proteinG: null, fatG: 60 }]);
  });

  describe('days the file has no mark for', () => {
    const file = [
      day({ partlyLogged: null }),
      day({ date: '2026-01-02', partlyLogged: true }),
      day({ date: '2026-01-03', partlyLogged: false }),
    ];
    const marks = (unmarkedDays?: UnmarkedDays) =>
      planHistoryImport(file, NOTHING_STORED, unmarkedDays).days.toSave.map(
        ({ partlyLogged }) => partlyLogged,
      );

    it('are counted until it is said how they count', () => {
      expect(planHistoryImport(file, NOTHING_STORED).unanswered).toBe(1);
      expect(
        planHistoryImport(file, NOTHING_STORED, UnmarkedDays.FULLY_LOGGED)
          .unanswered,
      ).toBe(0);
    });

    it('all count as said, and the marked ones as the file has them', () => {
      expect(marks(UnmarkedDays.FULLY_LOGGED)).toEqual([false, true, false]);
      expect(marks(UnmarkedDays.PARTLY_LOGGED)).toEqual([true, true, false]);
    });

    it('raise no question where the answer changes nothing', () => {
      const unmarked = { partlyLogged: null };
      const { unanswered } = planHistoryImport(
        [
          { ...weighIn(70), ...unmarked },
          day({ ...unmarked, date: '2026-01-02', intakeKcal: 0 }),
          day({ ...unmarked, date: '2026-01-03', intakeKcal: 10_001 }),
          day({ ...unmarked, date: '2026-01-04' }),
        ],
        { ...NOTHING_STORED, loggedDates: new Set(['2026-01-04']) },
      );

      expect(unanswered).toBe(0);
    });
  });

  it('takes a day the file has as 0 as a total of 0', () => {
    const { days } = planHistoryImport(
      [day({ intakeKcal: 0, proteinG: 0, fatG: 0, carbsG: 0 })],
      NOTHING_STORED,
    );

    expect(days.toSave).toMatchObject([{ kcal: 0 }]);
  });

  describe('with a history from before', () => {
    it('leaves alone what is the same after rounding', () => {
      const plan = planHistoryImport(
        [day({ scaleWeightKg: 70.62, intakeKcal: 2000.04 })],
        {
          ...NOTHING_STORED,
          weighIns: new Map([
            ['2026-01-01', { weightKg: 70.6, imported: true }],
          ]),
          days: new Map([['2026-01-01', TOTAL]]),
        },
      );

      expect(plan.weighIns).toEqual({ ...EMPTY, unchanged: 1, toSave: [] });
      expect(plan.days).toEqual({ ...EMPTY, unchanged: 1, toSave: [] });
    });

    it.each([
      ['calories', { intakeKcal: 2100 }],
      ['protein', { proteinG: 121 }],
      ['fat', { fatG: 61 }],
      ['carbs', { carbsG: null }],
      ['the mark', { partlyLogged: true }],
    ])('updates an imported day when %s changed', (_, change) => {
      const { days } = planHistoryImport([day(change)], {
        ...NOTHING_STORED,
        days: new Map([['2026-01-01', TOTAL]]),
      });

      expect(days).toMatchObject({ added: 0, updated: 1, unchanged: 0 });
      expect(days.toSave).toHaveLength(1);
    });

    it('updates an imported weigh-in and keeps one typed in Macros', () => {
      const { weighIns } = planHistoryImport(
        [weighIn(71), weighIn(72, '2026-01-02')],
        {
          ...NOTHING_STORED,
          weighIns: new Map([
            ['2026-01-01', { weightKg: 70, imported: true }],
            ['2026-01-02', { weightKg: 70, imported: false }],
          ]),
        },
      );

      expect(weighIns).toEqual({
        ...EMPTY,
        updated: 1,
        kept: 1,
        toSave: [{ date: '2026-01-01', weightKg: 71 }],
      });
    });

    it('keeps a day with entries of its own, and still takes its weigh-in', () => {
      const plan = planHistoryImport([day({ scaleWeightKg: 70 })], {
        ...NOTHING_STORED,
        loggedDates: new Set(['2026-01-01']),
      });

      expect(plan.days).toEqual({ ...EMPTY, kept: 1, toSave: [] });
      expect(plan.weighIns.added).toBe(1);
    });
  });

  describe('what Macros does not take', () => {
    it.each([
      [19.9, 'A weigh-in is between 20 and 400 kg'],
      [400.1, 'A weigh-in is between 20 and 400 kg'],
      [NaN, 'A weigh-in is between 20 and 400 kg'],
    ])('leaves out a weigh-in of %s kg and says why', (weight, reason) => {
      const { weighIns } = planHistoryImport([weighIn(weight)], NOTHING_STORED);

      expect(weighIns).toEqual({
        ...EMPTY,
        leftOut: [{ date: '2026-01-01', reason }],
        toSave: [],
      });
    });

    it('takes a weigh-in at either limit', () => {
      const { weighIns } = planHistoryImport(
        [weighIn(20), weighIn(400, '2026-01-02')],
        NOTHING_STORED,
      );

      expect(weighIns.added).toBe(2);
    });

    it.each([
      [
        { intakeKcal: -1 },
        'The number of calories is not between 0 and 10,000',
      ],
      [
        { intakeKcal: 10_000.1 },
        'The number of calories is not between 0 and 10,000',
      ],
      [
        { proteinG: 1000.1 },
        'The amount of protein is not between 0 and 1,000 g',
      ],
      [{ fatG: -1 }, 'The amount of fat is not between 0 and 1,000 g'],
      [
        { carbsG: Infinity },
        'The amount of carbs is not between 0 and 1,000 g',
      ],
      [{ intakeKcal: null }, 'The export has macros for it but no calories'],
    ])('leaves out a day with %p and says why', (values, reason) => {
      const { days } = planHistoryImport([day(values)], NOTHING_STORED);

      expect(days).toEqual({
        ...EMPTY,
        leftOut: [{ date: '2026-01-01', reason }],
        toSave: [],
      });
    });

    it('leaves out a date outside the years Macros takes', () => {
      const { weighIns, days } = planHistoryImport(
        [day({ date: '0026-01-01', scaleWeightKg: 70 })],
        NOTHING_STORED,
      );

      const leftOut = [
        {
          date: '0026-01-01',
          reason: 'The date is not between 1900 and 2199',
        },
      ];
      expect(weighIns).toEqual({ ...EMPTY, leftOut, toSave: [] });
      expect(days).toEqual({ ...EMPTY, leftOut, toSave: [] });
    });
  });
});
