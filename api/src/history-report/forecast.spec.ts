import { generateHistory } from '../expenditure/testing/history-generator';
import {
  countSeparate,
  scoreForecasts,
  stretchesOf,
  type ForecastDay,
  type Stretch,
} from './forecast';

/** Days in a row at 75 kg and 2,300 kcal, unless changed. */
function daysOf(
  count: number,
  dayAt: (index: number) => Partial<ForecastDay> = () => ({}),
): ForecastDay[] {
  return Array.from({ length: count }, (_, i) => ({
    scaleWeightKg: 75,
    trendKg: 75,
    intakeKcal: 2300,
    ...dayAt(i),
  }));
}

function startDays(days: readonly ForecastDay[], length = 14): number[] {
  return stretchesOf(days, length).map((stretch) => stretch.startDay);
}

describe('stretchesOf', () => {
  it('starts a stretch every 7 days while its last day is in the history', () => {
    // The first start day with 3 weigh-ins behind it is day 7.
    expect(startDays(daysOf(29))).toEqual([7, 14]);
    expect(startDays(daysOf(28))).toEqual([7]);
    expect(startDays(daysOf(43), 28)).toEqual([7, 14]);
  });

  it('sums the food from the start day up to the day before the last', () => {
    const days = daysOf(22, (i) => ({
      intakeKcal: i < 7 || i > 20 ? 9999 : 2000 + i,
      trendKg: 75 - i * 0.1,
    }));
    const [stretch] = stretchesOf(days, 14);
    // 14 days from day 7 to day 20, whose average is 2,013.5.
    expect(stretch.intakeKcal).toBeCloseTo(14 * 2013.5, 6);
    expect(stretch.trendChangeKg).toBeCloseTo(-1.4, 9);
  });

  it('counts missing intake as the average of the stretch', () => {
    const days = daysOf(22, (i) => ({
      intakeKcal: i >= 7 && i < 10 ? null : 2300,
    }));
    const [stretch] = stretchesOf(days, 14);
    expect(stretch.intakeKcal).toBeCloseTo(14 * 2300, 6);
  });

  it('skips a stretch with intake on less than three quarters of its days', () => {
    const missing = (count: number) =>
      daysOf(22, (i) => (i >= 7 && i < 7 + count ? { intakeKcal: null } : {}));
    expect(startDays(missing(3))).toEqual([7]);
    expect(startDays(missing(4))).toEqual([]);
  });

  it.each([
    ['the start day', 7],
    ['the last day', 21],
  ])('needs 3 weigh-ins in the 7 days up to %s', (_end, end) => {
    const weighed = (count: number) =>
      daysOf(22, (i) =>
        i > end - 7 && i <= end - count ? { scaleWeightKg: null } : {},
      );
    expect(startDays(weighed(3))).toEqual([7]);
    expect(startDays(weighed(2))).toEqual([]);
  });

  it('skips a stretch before there is a trend', () => {
    expect(startDays(daysOf(22, () => ({ trendKg: null })))).toEqual([]);
  });
});

describe('countSeparate', () => {
  it.each([
    ['none', [], 0],
    ['weekly ones, of which every other is apart', [0, 7, 14, 21, 28], 3],
    ['two that touch at the ends', [0, 14], 2],
    ['two groups with a gap between', [0, 7, 70, 77], 2],
  ])(
    'counts the stretches of 14 days that share no day: %s',
    (_, starts, n) => {
      const stretches = starts.map((startDay) => ({
        startDay,
        days: 14,
        intakeKcal: 0,
        trendChangeKg: 0,
      }));
      expect(countSeparate(stretches)).toBe(n);
    },
  );
});

describe('scoreForecasts', () => {
  const stretch: Stretch = {
    startDay: 0,
    days: 14,
    intakeKcal: 14 * 2000,
    trendChangeKg: -1,
  };

  it('is the forecast minus what happened, in kg and in kcal a day', () => {
    // 550 kcal a day short is 1 kg in 14 days, so 2,550 is right; 2,000 forecasts
    // no change, 1 kg more than came; 3,100 forecasts 2 kg less, 1 kg too little.
    const figures = [2000, 3100, 2000, 2000];
    const stretches = figures.map((_, startDay) => ({ ...stretch, startDay }));
    const score = scoreForecasts(stretches, (day) => figures[day]);
    expect(score?.stretches).toBe(4);
    expect(score?.biasKg).toBeCloseTo(0.5, 9);
    expect(score?.absoluteKg).toBeCloseTo(1, 9);
    expect(score?.biasKcal).toBeCloseTo(275, 6);
    expect(score?.absoluteKcal).toBeCloseTo(550, 6);
  });

  it('has nothing to say without a stretch', () => {
    expect(scoreForecasts([], () => 2500)).toBeNull();
  });

  it.each([14, 28])(
    'gives the true expenditure no error over %i days of a history without noise',
    (length) => {
      const { days, truth } = generateHistory({
        seed: 1,
        startDate: '2025-01-01',
        days: 120,
        startWeightKg: 75,
        expenditure: { kind: 'constant', kcal: 2500 },
        intake: { kind: 'constant', kcal: 2100, variationKcal: 600 },
      });
      // True weight stands in for the trend, which trails it.
      const input = days.map((day, i) => ({
        ...day,
        trendKg: truth[i].weightKg,
      }));
      const stretches = stretchesOf(input, length);
      expect(stretches.length).toBeGreaterThan(10);
      const right = scoreForecasts(stretches, () => 2500);
      expect(right?.absoluteKg).toBeCloseTo(0, 9);
      const wrong = scoreForecasts(stretches, () => 2400);
      expect(wrong?.biasKcal).toBeCloseTo(100, 6);
    },
  );
});
