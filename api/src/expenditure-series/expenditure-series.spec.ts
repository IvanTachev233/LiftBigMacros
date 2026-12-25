import { addDays, type DayInput } from '../expenditure/day';
import { EstimateState } from '../expenditure/estimate-state';
import {
  estimateExpenditure,
  type ExpenditureEstimate,
} from '../expenditure/expenditure-filter';
import {
  ActivityLevel,
  Sex,
  startingExpenditure,
} from '../expenditure/starting-expenditure';
import { historyOf } from '../expenditure/testing/judged-cases';
import { trendWeight } from '../expenditure/trend-weight';
import { expenditureSeries, type LoggedHistory } from './expenditure-series';

// The spec's example: 30 in 2026, and 2,759 kcal at 80 kg
const MAN = {
  sex: Sex.MALE,
  yearOfBirth: 1996,
  heightCm: 180,
  activityLevel: ActivityLevel.MODERATELY_ACTIVE,
};
const FIRST = '2026-03-01';

/** Engine days as the database gives them: only the days that have a value */
const asLogged = (days: readonly DayInput[]): LoggedHistory => ({
  weighIns: days.flatMap(({ date, scaleWeightKg }) =>
    scaleWeightKg === null ? [] : [{ date, weightKg: scaleWeightKg }],
  ),
  usableIntake: days.flatMap(({ date, intakeKcal }) =>
    intakeKcal === null ? [] : [{ date, kcal: intakeKcal }],
  ),
});

/** `count` days from FIRST, each weighed and logged unless a rule says no */
const logged = (
  count: number,
  {
    weighed = () => true,
    ate = () => true,
  }: {
    weighed?: (day: number) => boolean;
    ate?: (day: number) => boolean;
  } = {},
): LoggedHistory =>
  asLogged(
    Array.from({ length: count }, (_, i) => ({
      date: addDays(FIRST, i),
      scaleWeightKg: weighed(i + 1) ? 80 : null,
      intakeKcal: ate(i + 1) ? 2759 : null,
    })),
  );
const day = (number: number) => addDays(FIRST, number - 1);
const lastOf = (history: LoggedHistory, to: string) =>
  expenditureSeries(history, MAN, { to }).at(-1);

describe('expenditureSeries', () => {
  describe('a seeded history with gaps', () => {
    const { days } = historyOf(3, {
      removeWeighIns: { kind: 'random', fraction: 0.3 },
      removeIntake: { kind: 'random', fraction: 0.2 },
    });
    const history = asLogged(days);
    const first = [history.weighIns[0].date, history.usableIntake[0].date]
      .sort()
      .at(0)!;
    const fromFirst = days.filter(({ date }) => date >= first);
    const to = days.at(-1)!.date;
    const estimates = estimateExpenditure(fromFirst, {
      startKcal: startingExpenditure({
        ...MAN,
        age: 29,
        weightKg: history.weighIns[0].weightKg,
      }),
    });
    const figures = ({
      estimateKcal,
      lowKcal,
      highKcal,
    }: ExpenditureEstimate) => ({ estimateKcal, lowKcal, highKcal });

    it("has the engine's estimate, range and trend for every day", () => {
      const trend = trendWeight(fromFirst);

      expect(expenditureSeries(history, MAN, { to })).toEqual(
        fromFirst
          .map(({ date }, i) => ({
            date,
            ...figures(estimates[i]),
            state: expect.any(String) as string,
            trendWeightKg: trend[i],
            energyBalanceKcal: expect.any(Number) as number,
          }))
          .map((row, i) =>
            // Nothing was eaten before the first day
            i === 0 ? { ...row, energyBalanceKcal: null } : row,
          ),
      );
    });

    it('has the same rows when it is asked for a part', () => {
      const all = expenditureSeries(history, MAN, { to });
      const from = addDays(to, -29);

      expect(expenditureSeries(history, MAN, { from, to })).toEqual(
        all.slice(-30),
      );
    });

    it('starts on the first day of the history when asked for earlier', () => {
      const all = expenditureSeries(history, MAN, { to });

      expect(
        expenditureSeries(history, MAN, { from: addDays(first, -40), to }),
      ).toEqual(all);
    });
  });

  describe('the start', () => {
    it("is the formula's figure, on pause, with one weigh-in", () => {
      const rows = expenditureSeries(logged(1, { ate: () => false }), MAN, {
        to: FIRST,
      });

      expect(rows).toEqual([
        {
          date: FIRST,
          estimateKcal: 2759,
          lowKcal: expect.any(Number) as number,
          highKcal: expect.any(Number) as number,
          state: EstimateState.ON_PAUSE,
          trendWeightKg: 80,
          energyBalanceKcal: null,
        },
      ]);
      expect(rows[0].lowKcal).toBeLessThan(2759);
      expect(rows[0].highKcal).toBeGreaterThan(2759);
    });

    it("uses the age on the history's first day and its first weigh-in", () => {
      // Food from 30 December 2020, when he was 24, and a first weigh-in in 2021
      const rows = expenditureSeries(
        {
          weighIns: [
            { date: '2021-01-02', weightKg: 70 },
            { date: '2026-03-01', weightKg: 80 },
          ],
          usableIntake: [{ date: '2020-12-30', kcal: 2500 }],
        },
        MAN,
        { to: '2021-01-02' },
      );

      expect(rows.map(({ date }) => date)).toEqual([
        '2020-12-30',
        '2020-12-31',
        '2021-01-01',
        '2021-01-02',
      ]);
      // (700 + 1,125 - 120 + 5) x 1.55
      expect(rows.map(({ estimateKcal }) => estimateKcal)).toEqual(
        new Array(4).fill(2651),
      );
      expect(rows.map(({ trendWeightKg }) => trendWeightKg)).toEqual([
        null,
        null,
        null,
        70,
      ]);
    });
  });

  describe('the state', () => {
    const stateOn = (history: LoggedHistory, number: number) => {
      const row = lastOf(history, day(number));
      expect(row!.lowKcal).toBeLessThan(row!.estimateKcal);
      expect(row!.highKcal).toBeGreaterThan(row!.estimateKcal);
      return row!.state;
    };

    it('is updating while the range is wide, and confident later', () => {
      expect(stateOn(logged(60), 10)).toBe(EstimateState.UPDATING);
      expect(stateOn(logged(60), 60)).toBe(EstimateState.CONFIDENT);
    });

    it('is on pause when 4 of the 7 days before have no usable intake', () => {
      const without = (days: number[]) =>
        logged(60, { ate: (number) => !days.includes(number) });

      expect(stateOn(without([53, 55, 57]), 60)).toBe(EstimateState.CONFIDENT);
      expect(stateOn(without([53, 55, 57, 59]), 60)).toBe(
        EstimateState.ON_PAUSE,
      );
    });

    it('is on pause with fewer than 2 weigh-ins in 14 days', () => {
      const lastTwo = (earlier: number) =>
        logged(60, {
          weighed: (number) =>
            number <= 40 || number === earlier || number === 60,
        });

      expect(stateOn(lastTwo(47), 60)).not.toBe(EstimateState.ON_PAUSE);
      expect(stateOn(lastTwo(46), 60)).toBe(EstimateState.ON_PAUSE);
    });
  });

  it("doesn't count what is eaten on the last day, which is today", () => {
    const before = logged(30, { ate: (number) => number < 30 });
    const feast = {
      ...before,
      usableIntake: [...before.usableIntake, { date: day(30), kcal: 9000 }],
    };

    expect(expenditureSeries(feast, MAN, { to: day(30) })).toEqual(
      expenditureSeries(before, MAN, { to: day(30) }),
    );
  });

  it("isn't changed by anything after its end", () => {
    const rows = expenditureSeries(logged(20), MAN, { to: day(20) });

    expect(expenditureSeries(logged(40), MAN, { to: day(20) })).toEqual(rows);
  });

  describe('energy balance', () => {
    const balanceOn = (intake: [number, number][], number: number) => {
      const row = lastOf(
        {
          weighIns: [{ date: FIRST, weightKg: 80 }],
          usableIntake: intake.map(([on, kcal]) => ({ date: day(on), kcal })),
        },
        day(number),
      );
      return row!.energyBalanceKcal;
    };

    // One weigh-in leaves the estimate at 2,759
    it('is the average over the usable days of the last 7, minus expenditure', () => {
      // Day 1 is 8 days before day 9, and day 9 is today
      const intake: [number, number][] = [
        [1, 9000],
        [2, 2000],
        [5, 2300],
        [8, 2600],
        [9, 9000],
      ];
      expect(balanceOn(intake, 9)).toBe(2300 - 2759);
    });

    it('is null without a usable day among them', () => {
      expect(balanceOn([[1, 2000]], 8)).toBe(2000 - 2759);
      expect(balanceOn([[1, 2000]], 9)).toBeNull();
    });
  });

  describe('the range', () => {
    it('ends on the last day with anything logged when no end is given', () => {
      expect(expenditureSeries(logged(20), MAN, {})).toHaveLength(20);
    });

    it('has no rows before the history', () => {
      expect(
        expenditureSeries(logged(20), MAN, { to: addDays(FIRST, -1) }),
      ).toEqual([]);
    });

    it('has no rows without a weigh-in up to its end', () => {
      expect(
        expenditureSeries(logged(20, { weighed: () => false }), MAN, {}),
      ).toEqual([]);
    });

    it('covers at most 7,320 days, and without a start the last ones', () => {
      const long: LoggedHistory = {
        weighIns: [{ date: '1996-01-01', weightKg: 80 }],
        usableIntake: [],
      };

      expect(() =>
        expenditureSeries(long, MAN, { from: '1996-01-01', to: FIRST }),
      ).toThrow('An expenditure series covers at most 7320 days');
      const rows = expenditureSeries(long, MAN, { to: FIRST });
      expect(rows).toHaveLength(7320);
      expect(rows.at(-1)!.date).toBe(FIRST);
    });
  });
});
