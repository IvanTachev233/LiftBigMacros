import { addDays, daysBetween } from '../expenditure/day';
import { trendWeight } from '../expenditure/trend-weight';
import { weightSeries } from './weight-series';

// Made up, with days missing between some of them
const WEIGH_INS = [
  { date: '2026-02-20', weightKg: 80 },
  { date: '2026-02-21', weightKg: 81.2 },
  { date: '2026-02-23', weightKg: 79.6 },
  { date: '2026-03-04', weightKg: 78.9 },
  { date: '2026-03-05', weightKg: 79.3 },
];
const FIRST = WEIGH_INS[0].date;

/** The engine's trend, given every day from the first weigh-in to `to`. */
function engineTrend(to: string): Map<string, number | null> {
  const days = Array.from({ length: daysBetween(FIRST, to) + 1 }, (_, i) => {
    const date = addDays(FIRST, i);
    const weighIn = WEIGH_INS.find((w) => w.date === date);
    return { date, scaleWeightKg: weighIn?.weightKg ?? null };
  });
  const trend = trendWeight(days);
  return new Map(days.map(({ date }, i) => [date, trend[i]]));
}

describe('weightSeries', () => {
  it('has one row for each day, with null on days without a weigh-in', () => {
    const rows = weightSeries(WEIGH_INS, {
      from: '2026-02-20',
      to: '2026-02-24',
    });

    expect(rows.map((row) => [row.date, row.scaleWeightKg])).toEqual([
      ['2026-02-20', 80],
      ['2026-02-21', 81.2],
      ['2026-02-22', null],
      ['2026-02-23', 79.6],
      ['2026-02-24', null],
    ]);
  });

  it("has the engine's trend on every day", () => {
    const to = '2026-03-08';

    const rows = weightSeries(WEIGH_INS, { from: FIRST, to });

    expect(rows).toHaveLength(17);
    expect(rows.map((row) => row.trendWeightKg)).toEqual([
      ...engineTrend(to).values(),
    ]);
  });

  it('counts the weigh-ins before the range in the trend', () => {
    const to = '2026-03-06';
    const expected = engineTrend(to);

    const rows = weightSeries(WEIGH_INS, { from: '2026-03-04', to });

    expect(rows.map((row) => [row.date, row.trendWeightKg])).toEqual([
      ['2026-03-04', expected.get('2026-03-04')],
      ['2026-03-05', expected.get('2026-03-05')],
      ['2026-03-06', expected.get('2026-03-06')],
    ]);
    // A trend begun at the range would be the scale weight on its first day
    expect(rows[0].trendWeightKg).not.toBeCloseTo(78.9, 1);
  });

  it('has no trend before the first weigh-in', () => {
    const rows = weightSeries(WEIGH_INS, {
      from: '2026-02-18',
      to: '2026-02-20',
    });

    expect(rows).toEqual([
      { date: '2026-02-18', scaleWeightKg: null, trendWeightKg: null },
      { date: '2026-02-19', scaleWeightKg: null, trendWeightKg: null },
      { date: '2026-02-20', scaleWeightKg: 80, trendWeightKg: 80 },
    ]);
  });

  it('runs from the first weigh-in to the last when a bound is left out', () => {
    const datesOf = (range: { from?: string; to?: string }) =>
      weightSeries(WEIGH_INS, range).map((row) => row.date);

    const all = datesOf({});
    expect(all).toHaveLength(14);
    expect(all[0]).toBe('2026-02-20');
    expect(all[13]).toBe('2026-03-05');
    expect(datesOf({ from: '2026-03-04' })).toEqual([
      '2026-03-04',
      '2026-03-05',
    ]);
    expect(datesOf({ to: '2026-02-21' })).toEqual(['2026-02-20', '2026-02-21']);
  });

  it('is empty when a left-out bound leaves no days', () => {
    expect(weightSeries([], {})).toEqual([]);
    expect(weightSeries([], { from: '2026-03-01' })).toEqual([]);
    expect(weightSeries([], { to: '2026-03-01' })).toEqual([]);
    expect(weightSeries(WEIGH_INS, { from: '2026-04-01' })).toEqual([]);
    expect(weightSeries(WEIGH_INS, { to: '2026-01-01' })).toEqual([]);
  });

  it('has a row for each day asked for even without weigh-ins', () => {
    const range = { from: '2026-03-01', to: '2026-03-02' };
    expect(weightSeries([], range)).toEqual([
      { date: '2026-03-01', scaleWeightKg: null, trendWeightKg: null },
      { date: '2026-03-02', scaleWeightKg: null, trendWeightKg: null },
    ]);
  });

  describe('over many years', () => {
    const start = '2000-01-01';
    const longest = { from: start, to: addDays(start, 7319) };

    it('covers up to 7,320 days', () => {
      expect(weightSeries([], longest)).toHaveLength(7320);
    });

    it('refuses more when the start is given, saying the limit', () => {
      const to = addDays(start, 7320);
      const message = `A weight series covers at most 7320 days; ${start} to ${to} is 7321`;

      expect(() => weightSeries([], { from: start, to })).toThrow(message);
      // The end left out: the last weigh-in is as far away
      expect(() =>
        weightSeries([{ date: to, weightKg: 80 }], { from: start }),
      ).toThrow(message);
    });

    it.each([
      ['given', { to: addDays(start, 7320) }],
      ['left out', {}],
    ])(
      'without a start has the last 7,320 days, with the end %s',
      (_, range) => {
        const weighIns = [
          { date: start, weightKg: 80 },
          { date: addDays(start, 7320), weightKg: 82 },
        ];

        const rows = weightSeries(weighIns, range);

        expect(rows).toHaveLength(7320);
        // The day after the first weigh-in, which still counts in the trend
        expect(rows[0]).toEqual({
          date: '2000-01-02',
          scaleWeightKg: null,
          trendWeightKg: 80,
        });
        expect(rows[7319].scaleWeightKg).toBe(82);
      },
    );
  });
});
