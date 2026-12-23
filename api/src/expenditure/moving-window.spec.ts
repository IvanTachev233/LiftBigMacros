import { addDays, type DayInput } from './day';
import { estimateByMovingWindow } from './moving-window';

const START_DATE = '2025-01-01';
const START_KCAL = 2800;
/** The index of the 21st day, the first with three whole weeks to go on. */
const DAY_21 = 20;

/** Days in a row from the start date, 75 kg and 2,300 kcal unless changed. */
function daysOf(
  count: number,
  dayAt: (index: number) => Partial<DayInput> = () => ({}),
): DayInput[] {
  return Array.from({ length: count }, (_, i) => ({
    date: addDays(START_DATE, i),
    scaleWeightKg: 75,
    intakeKcal: 2300,
    ...dayAt(i),
  }));
}

function estimate(days: readonly DayInput[]): number[] {
  return estimateByMovingWindow(days, { startKcal: START_KCAL });
}

function expectAll(values: readonly number[], kcal: number): void {
  expect(values.length).toBeGreaterThan(0);
  for (const value of values) {
    expect(value).toBeCloseTo(kcal, 6);
  }
}

describe('estimateByMovingWindow', () => {
  it('gives the intake when weight and intake stay the same', () => {
    expectAll(estimate(daysOf(40)).slice(DAY_21), 2300);
  });

  it.each([
    // 0.05 kg a day is 385 kcal a day.
    ['loss', -0.05, 2685],
    ['gain', 0.05, 1915],
  ])(
    'adds a steady %s of weight to a steady intake',
    (_way, kgPerDay, expected) => {
      const days = daysOf(40, (i) => ({ scaleWeightKg: 75 + kgPerDay * i }));
      expectAll(estimate(days).slice(DAY_21), expected);
    },
  );

  it('fits the slope to every weigh-in by least squares', () => {
    // One kg more on the last of 21 days gives a slope of 10 / 770 kg a day,
    // which is 100 kcal. From the first and last weigh-in it would be 385.
    const days = daysOf(21, (i) => (i === DAY_21 ? { scaleWeightKg: 76 } : {}));
    expect(estimate(days)[DAY_21]).toBeCloseTo(2200, 6);
  });

  it('averages the intake of the last 21 days, the day itself included', () => {
    const days = daysOf(21, (i) => (i === DAY_21 ? { intakeKcal: 4400 } : {}));
    expect(estimate(days)[DAY_21]).toBeCloseTo(2400, 6);
  });

  it('forgets a day once 21 days have followed it', () => {
    const days = daysOf(22, (i) =>
      i === 0 ? { scaleWeightKg: 76, intakeKcal: 4400 } : {},
    );
    const estimates = estimate(days);
    // The mirror of the two tests above: 100 kcal from each.
    expect(estimates[DAY_21]).toBeCloseTo(2500, 6);
    expect(estimates[DAY_21 + 1]).toBeCloseTo(2300, 6);
  });

  // The rules for missing days are Claude's: (draft — Ivan to confirm)
  describe('with missing days', () => {
    const everyThird = (i: number) => i % 3 === 0;

    it('fits the slope to the weigh-ins there are, on their own dates', () => {
      const days = daysOf(40, (i) => ({
        scaleWeightKg: everyThird(i) ? null : 75 - 0.05 * i,
      }));
      expectAll(estimate(days).slice(DAY_21), 2685);
    });

    it('averages the days with intake, and does not count the others as 0', () => {
      const days = daysOf(40, (i) =>
        everyThird(i) ? { intakeKcal: null } : {},
      );
      expectAll(estimate(days).slice(DAY_21), 2300);
    });

    it('gives the same whether missing days are null or left out', () => {
      const gone = (i: number) => i >= 25 && i <= 30;
      const days = daysOf(45, (i) => ({
        scaleWeightKg: gone(i) ? null : 75 - 0.002 * i * i,
        intakeKcal: gone(i) ? null : 2000 + 10 * i,
      }));
      const present = (_: unknown, i: number) => !gone(i);
      expect(estimate(days.filter(present))).toEqual(
        estimate(days).filter(present),
      );
    });

    it.each<[string, Partial<DayInput>]>([
      ['a second weigh-in', { scaleWeightKg: null }],
      ['any intake', { intakeKcal: null }],
    ])('stays where it was when 21 days pass without %s', (_, missing) => {
      const days = daysOf(60, (i) => (i > 30 ? missing : {}));
      const estimates = estimate(days);
      expect(estimates[30]).toBeCloseTo(2300, 6);
      const kept = estimates.slice(52);
      expect(kept).toEqual(new Array<number>(8).fill(estimates[51]));
      expectAll(kept, 2300);
    });
  });

  describe('with too little to go on', () => {
    it('gives the starting figure for the first 20 days', () => {
      const estimates = estimate(daysOf(21));
      expect(estimates.slice(0, DAY_21)).toEqual(
        new Array<number>(20).fill(START_KCAL),
      );
      expect(estimates[DAY_21]).not.toBe(START_KCAL);
    });

    it.each<[string, (i: number) => Partial<DayInput>]>([
      ['no weigh-ins', () => ({ scaleWeightKg: null })],
      ['one weigh-in', (i) => (i === 25 ? {} : { scaleWeightKg: null })],
      ['no intake', () => ({ intakeKcal: null })],
    ])('gives the starting figure throughout with %s', (_case, dayAt) => {
      expect(estimate(daysOf(60, dayAt))).toEqual(
        new Array<number>(60).fill(START_KCAL),
      );
    });

    it('gives nothing for no days', () => {
      expect(estimate([])).toEqual([]);
    });
  });

  describe('input it refuses, as the filter does', () => {
    it.each<[string, Partial<DayInput>]>([
      ['a scale weight of NaN', { scaleWeightKg: NaN }],
      ['an intake as a string', { intakeKcal: '2300' as unknown as number }],
    ])('rejects %s and names the day', (_case, changed) => {
      const estimating = () =>
        estimate(daysOf(3, (i) => (i === 1 ? changed : {})));
      expect(estimating).toThrow(RangeError);
      expect(estimating).toThrow('2025-01-02');
    });

    it('rejects days out of order', () => {
      const [first, second] = daysOf(2);
      expect(() => estimate([second, first])).toThrow(RangeError);
    });

    it('rejects a starting figure of 0', () => {
      expect(() => estimateByMovingWindow([], { startKcal: 0 })).toThrow(
        RangeError,
      );
    });
  });
});
