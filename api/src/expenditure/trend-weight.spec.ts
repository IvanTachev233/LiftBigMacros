import { addDays, type DayInput } from './day';
import {
  generateHistory,
  type HistoryOptions,
} from './testing/history-generator';
import { TREND_TIME_CONSTANT_DAYS, trendWeight } from './trend-weight';

type WeighDay = Pick<DayInput, 'date' | 'scaleWeightKg'>;

const START = '2025-01-01';
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

const flat75: Omit<HistoryOptions, 'seed'> = {
  startDate: START,
  days: 120,
  startWeightKg: 75,
  expenditure: { kind: 'constant', kcal: 2500 },
  intake: { kind: 'balance', surplusKcal: 0 },
  scaleNoiseKg: 1,
};

/** One entry per value, on consecutive days from the start date. */
function daily(...scaleWeightsKg: (number | null)[]): WeighDay[] {
  return scaleWeightsKg.map((scaleWeightKg, i) => ({
    date: addDays(START, i),
    scaleWeightKg,
  }));
}

/** The trend as numbers. A missing value becomes NaN, which fails any check. */
function trendKg(days: readonly WeighDay[]): number[] {
  return trendWeight(days).map((kg) => kg ?? NaN);
}

describe('trendWeight', () => {
  describe('with few or no weigh-ins', () => {
    it('gives nothing for no days', () => {
      expect(trendWeight([])).toEqual([]);
    });

    it('returns the only weigh-in', () => {
      expect(trendWeight(daily(81.4))).toEqual([81.4]);
    });

    it('has no trend before the first weigh-in and holds it after the last', () => {
      expect(trendWeight(daily(null, null, 81.4, null, null))).toEqual([
        null,
        null,
        81.4,
        81.4,
        81.4,
      ]);
    });

    it('does not lean on the first weigh-in more than on the second', () => {
      const [, second] = trendKg(daily(76, 74));
      expect(second).toBeGreaterThan(74.9);
      expect(second).toBeLessThanOrEqual(75);
    });
  });

  it('stays within 0.35 kg of a flat 75 kg after day 14 in the median history and 0.6 kg in the worst, with ±1 kg of noise', () => {
    // The target is Ivan's, 2026-12-22: the largest distance from 75 kg on any
    // of days 15 to 120, over 100 histories. When he set it, the 10-day time
    // constant measured 0.303 kg in the median history and 0.565 in the worst.
    const farthestKg = Array.from({ length: 100 }, (_, i) => {
      const { days } = generateHistory({ ...flat75, seed: i + 1 });
      const settled = trendKg(days).slice(14);
      expect(settled).toHaveLength(106);
      return Math.max(...settled.map((kg) => Math.abs(kg - 75)));
    }).sort((a, b) => a - b);
    const medianKg = (farthestKg[49] + farthestKg[50]) / 2;
    expect(medianKg).toBeLessThan(0.35);
    expect(Math.max(...farthestKg)).toBeLessThan(0.6);
  });

  describe('over a 10-day gap', () => {
    const FIRST_MISSING = 50;
    const LAST_MISSING = 59;
    const RETURN = LAST_MISSING + 1;
    const histories = SEEDS.map(
      (seed) =>
        generateHistory({
          ...flat75,
          seed,
          removeWeighIns: {
            kind: 'range',
            firstDay: FIRST_MISSING,
            lastDay: LAST_MISSING,
          },
        }).days,
    );

    it('does not move during the gap', () => {
      for (const days of histories) {
        const trend = trendKg(days);
        const before = trend[FIRST_MISSING - 1];
        expect(trend.slice(FIRST_MISSING, RETURN)).toEqual(
          new Array<number>(10).fill(before),
        );
        expect(before).not.toBeNaN();
      }
    });

    it('moves toward the weigh-in that ends the gap, and not past it', () => {
      for (const days of histories) {
        const trend = trendKg(days);
        const before = trend[LAST_MISSING];
        const differenceKg = (days[RETURN].scaleWeightKg ?? NaN) - before;
        // 0 is no move, 1 is all the way to the weigh-in.
        const shareMoved = (trend[RETURN] - before) / differenceKg;
        expect(shareMoved).toBeGreaterThan(0);
        expect(shareMoved).toBeLessThanOrEqual(1);
      }
    });

    it('gives the same trend whether the missing days are null or absent', () => {
      for (const days of histories) {
        const isPresent = (_: unknown, i: number) =>
          i < FIRST_MISSING || i > LAST_MISSING;
        const present = days.filter(isPresent);
        expect(present).toHaveLength(110);
        expect(trendKg(present)).toEqual(trendKg(days).filter(isPresent));
        expect(trendKg(present).filter(Number.isNaN)).toEqual([]);
      }
    });
  });

  it('is pulled more by a weigh-in the longer the gap before it', () => {
    const steadyMonth = daily(...new Array<number>(30).fill(75));
    const pullsKg = [1, 3, 10, 30].map((gapDays) => {
      const date = addDays(START, 29 + gapDays);
      const trend = trendKg([...steadyMonth, { date, scaleWeightKg: 76 }]);
      return trend[30] - 75;
    });
    expect(pullsKg[0]).toBeGreaterThan(0);
    expect(pullsKg[1]).toBeGreaterThan(pullsKg[0]);
    expect(pullsKg[2]).toBeGreaterThan(pullsKg[1]);
    expect(pullsKg[3]).toBeGreaterThan(pullsKg[2]);
    expect(pullsKg[3]).toBeLessThan(1);
  });

  describe('with a steady loss of 0.5 kg a week', () => {
    const { days, truth } = generateHistory({
      ...flat75,
      seed: 1,
      days: 240,
      intake: { kind: 'balance', surplusKcal: -550 },
      scaleNoiseKg: 0,
    });

    it('falls at the true rate once settled', () => {
      const trend = trendKg(days);
      expect(trend[239]).toBeLessThan(trend[0]);
      expect(trend[239] - trend[232]).toBeCloseTo(-0.5, 3);
    });

    it('trails the true weight by about the time constant', () => {
      const lagKg = trendKg(days)[239] - truth[239].weightKg;
      const lagDays = lagKg / (0.5 / 7);
      expect(Math.abs(lagDays - TREND_TIME_CONSTANT_DAYS)).toBeLessThan(1);
    });
  });

  it('averages the weigh-ins so far, each fading with its age', () => {
    const fade = (days: number) => Math.exp(-days / TREND_TIME_CONSTANT_DAYS);
    const trend = trendKg(daily(75, 76, null, 74));
    expect(trend[1]).toBeCloseTo((75 * fade(1) + 76) / (fade(1) + 1), 10);
    expect(trend[3]).toBeCloseTo(
      (75 * fade(3) + 76 * fade(2) + 74) / (fade(3) + fade(2) + 1),
      10,
    );
  });

  it.each([
    ['NaN', NaN],
    ['Infinity', Infinity],
    // The `pg` driver gives `numeric` columns as strings.
    ['a string', '75.2' as unknown as number],
  ])('rejects %s as a scale weight and names the day', (_, scaleWeightKg) => {
    const days = daily(75, scaleWeightKg, 75);
    expect(() => trendWeight(days)).toThrow(RangeError);
    expect(() => trendWeight(days)).toThrow('2025-01-02');
  });

  describe('with dates in the wrong order', () => {
    const [first, second, third] = daily(75, null, 75);

    it('rejects a day before the one ahead of it', () => {
      expect(() => trendWeight([first, third, second])).toThrow(RangeError);
    });

    it('rejects the same day twice', () => {
      expect(() => trendWeight([first, second, second])).toThrow(RangeError);
    });
  });
});
