import { generateHistory } from './history-generator';
import {
  dayToDayChange,
  daysToStep,
  differences,
  errorsKcal,
  largestAbsolute,
  mean,
  meanAbsolute,
  meanSeries,
  median,
} from './measures';

describe('measures', () => {
  it('takes the truth away from the estimate, day by day', () => {
    const history = generateHistory({
      seed: 1,
      startDate: '2025-01-01',
      days: 3,
      startWeightKg: 75,
      expenditure: { kind: 'series', kcal: [2500, 2600, 2700] },
      intake: { kind: 'constant', kcal: 2500 },
    });
    const always2600 = () => [2600, 2600, 2600];
    expect(errorsKcal(always2600, history)).toEqual([100, 0, -100]);
  });

  it('keeps the sign in a mean and drops it in a mean distance', () => {
    expect(mean([-3, 1, -1])).toBe(-1);
    expect(meanAbsolute([-3, 1, -2])).toBe(2);
    expect(largestAbsolute([-3, 1, 2])).toBe(3);
  });

  it.each([
    ['an odd number of values', [5, 1, 3], 3],
    ['an even number of values', [10, 1, 3, 5], 4],
    ['one value', [7], 7],
  ])('finds the median of %s', (_case, values, expected) => {
    expect(median(values)).toBe(expected);
  });

  it('refuses series of different lengths', () => {
    expect(() => differences([1, 2], [1])).toThrow(RangeError);
  });

  it.each([mean, median, meanAbsolute, largestAbsolute])(
    'refuses to measure nothing: %p',
    (measure) => {
      expect(() => measure([])).toThrow(RangeError);
    },
  );

  it('averages several series day by day', () => {
    expect(
      meanSeries([
        [1, 2, 3],
        [3, 6, -3],
      ]),
    ).toEqual([2, 4, 0]);
  });

  it('refuses to average no series, or series of different lengths', () => {
    expect(() => meanSeries([])).toThrow(RangeError);
    expect(() => meanSeries([[1, 2], [1]])).toThrow(RangeError);
  });

  describe('dayToDayChange', () => {
    it('is the mean size of the change, up or down', () => {
      expect(dayToDayChange([2500, 2510, 2490, 2490])).toBe(10);
    });

    it('is 0 for an estimate that never moves', () => {
      expect(dayToDayChange([2500, 2500, 2500])).toBe(0);
    });

    it.each([[[]], [[2500]]])('refuses %p, which has no change', (values) => {
      expect(() => dayToDayChange(values)).toThrow(RangeError);
    });
  });

  describe('daysToStep', () => {
    const step = { stepDay: 1, newKcal: 2800 };

    it.each([
      ['counts from the step day', [2500, 2500, 2600, 2700, 2750], 2],
      ['waits until it stays', [2500, 2660, 2640, 2640, 2700, 2800], 3],
      ['counts too high like too low', [2500, 2700, 2960, 2940], 2],
      ['leaves out exactly 150 away', [2500, 2650, 2650, 2651], 2],
      ['is 0 when it is there on the step day', [2500, 2700, 2700], 0],
      ['is Infinity when it never comes', [2500, 2500, 2600], Infinity],
      ['is Infinity when it does not stay', [2500, 2800, 2600], Infinity],
    ])('%s', (_case, estimates, expected) => {
      expect(daysToStep(estimates, step)).toBe(expected);
    });

    it('refuses a step day outside the series', () => {
      expect(() => daysToStep([2500], step)).toThrow(RangeError);
    });
  });
});
