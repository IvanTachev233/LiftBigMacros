import { datesIn } from '../common/series-range';
import type { ExpenditureRow } from '../expenditure-series/expenditure-series';
import { addDays, type CalendarDate } from '../expenditure/day';
import { EstimateState } from '../expenditure/estimate-state';
import { Sex } from '../expenditure/starting-expenditure';
import { GoalKind, MacroStyle, WarningLine } from '../goals/targets';
import {
  checkInOf,
  DayState,
  NoSuggestionReason,
  weekBefore,
  type CheckInFacts,
  type CheckInGoal,
} from './check-in';

// A Monday, and the week that ended the day before
const TODAY = '2026-12-21';
const MONDAY = '2026-12-14';
const SUNDAY = '2026-12-20';
const WEEK = datesIn({ from: MONDAY, to: SUNDAY });
const LONG_AGO = '2026-10-01';

const LOSE: CheckInGoal = {
  startsOn: LONG_AGO,
  kind: GoalKind.LOSE,
  targetWeightKg: 75,
  speedKgPerWeek: 0.5,
  macroStyle: MacroStyle.HIGH_CARB,
  proteinGPerKg: null,
  fatPercent: null,
  acceptedLines: [],
};

// 2,759 kcal every day, and a trend that falls 0.1 kg a day to 80 kg today
const estimates = (
  change: (row: ExpenditureRow) => Partial<ExpenditureRow> = () => ({}),
): ExpenditureRow[] =>
  datesIn({ from: addDays(MONDAY, -1), to: TODAY }).map((date, i, all) => {
    const row: ExpenditureRow = {
      date,
      estimateKcal: 2759,
      lowKcal: 2559,
      highKcal: 2959,
      state: EstimateState.CONFIDENT,
      trendWeightKg: 80 + (all.length - 1 - i) / 10,
      energyBalanceKcal: -500,
    };
    return { ...row, ...change(row) };
  });
const eaten = (dates: readonly CalendarDate[], kcal = 2300) =>
  dates.map((date) => ({ date, kcal }));

// A week with everything logged, a goal to lose since long before it, and its
// first target
const facts = (change: Partial<CheckInFacts> = {}): CheckInFacts => ({
  today: TODAY,
  goals: [LOSE],
  targets: [{ startsOn: LONG_AGO, kcal: 2200 }],
  usableIntake: eaten(WEEK),
  partlyLogged: new Set(),
  estimates: estimates(),
  sex: Sex.MALE,
  ...change,
});
const reasonsOf = (change: Partial<CheckInFacts>) => {
  const { suggestion, noSuggestion } = checkInOf(facts(change));
  // Always one or the other
  expect(suggestion === null).toBe(noSuggestion.length > 0);
  return noSuggestion.map(({ reason }) => reason);
};

describe('weekBefore', () => {
  it.each([
    ['a Monday', '2026-12-21', '2026-12-14', '2026-12-20'],
    ['a Tuesday', '2026-12-22', '2026-12-14', '2026-12-20'],
    ['a Sunday, whose own week is not over', '2026-12-27', MONDAY, SUNDAY],
    ['the next Monday', '2026-12-28', '2026-12-21', '2026-12-27'],
    ['a Friday in a new year', '2027-01-01', '2026-12-21', '2026-12-27'],
    ['the day after a leap day', '2028-03-01', '2028-02-21', '2028-02-27'],
  ])('is the last Monday to Sunday before %s', (_, today, from, to) => {
    expect(weekBefore(today)).toEqual({ from, to });
  });
});

describe('checkInOf', () => {
  describe('the days', () => {
    it('are the seven of the week, each logged, partly logged or empty', () => {
      const checkIn = checkInOf(
        facts({
          usableIntake: eaten([...WEEK.slice(0, 3), ...WEEK.slice(5)]),
          partlyLogged: new Set([WEEK[3]]),
        }),
      );

      expect(checkIn).toMatchObject({
        weekStartsOn: MONDAY,
        weekEndsOn: SUNDAY,
        usableDays: 5,
      });
      expect(checkIn.days).toEqual([
        { date: WEEK[0], state: DayState.LOGGED },
        { date: WEEK[1], state: DayState.LOGGED },
        { date: WEEK[2], state: DayState.LOGGED },
        { date: WEEK[3], state: DayState.PARTLY_LOGGED },
        { date: WEEK[4], state: DayState.EMPTY },
        { date: WEEK[5], state: DayState.LOGGED },
        { date: WEEK[6], state: DayState.LOGGED },
      ]);
    });
  });

  describe('the progress', () => {
    it('sets the change in trend weight against the plan', () => {
      const { progress } = checkInOf(facts());

      // From the Sunday before to the Sunday it ends on
      expect(progress.trendChangeKg).toBeCloseTo(-0.7, 10);
      expect(progress.plannedChangeKg).toBeCloseTo(-0.5, 10);
      expect(progress.from).toBe(MONDAY);
    });

    it.each([
      [GoalKind.GAIN, 0.25, 0.25],
      [GoalKind.MAINTAIN, null, 0],
    ])('plans for the goal %s', (kind, speedKgPerWeek, planned) => {
      const goals = [
        { ...LOSE, kind, speedKgPerWeek, targetWeightKg: 90 } as CheckInGoal,
      ];
      expect(checkInOf(facts({ goals })).progress.plannedChangeKg).toBeCloseTo(
        planned,
        10,
      );
    });

    it('averages intake and target over the usable days alone', () => {
      const { progress } = checkInOf(
        facts({
          usableIntake: [
            { date: WEEK[0], kcal: 2000 },
            { date: WEEK[1], kcal: 2100 },
            { date: WEEK[5], kcal: 2200 },
            { date: WEEK[6], kcal: 2700 },
          ],
          targets: [
            { startsOn: LONG_AGO, kcal: 2200 },
            { startsOn: WEEK[1], kcal: 2300 },
          ],
        }),
      );

      expect(progress.averageIntakeKcal).toBe(2250);
      // One day at 2,200 and three at 2,300
      expect(progress.averageTargetKcal).toBe(2275);
    });

    it('judges each day by the goal it had', () => {
      const goals = [
        LOSE,
        { ...LOSE, startsOn: WEEK[2], speedKgPerWeek: 1 },
        // After the week, so it plans nothing for it
        { ...LOSE, startsOn: TODAY, kind: GoalKind.GAIN },
      ];
      // (2 x 0.5 + 5 x 1) / 7
      expect(checkInOf(facts({ goals })).progress.plannedChangeKg).toBeCloseTo(
        -6 / 7,
        10,
      );
    });

    it('counts from the day of the first goal', () => {
      const { progress, usableDays } = checkInOf(
        facts({
          goals: [{ ...LOSE, startsOn: WEEK[4] }],
          targets: [{ startsOn: WEEK[4], kcal: 2200 }],
          usableIntake: [
            ...eaten(WEEK.slice(0, 4), 3000),
            ...eaten(WEEK.slice(4), 2100),
          ],
        }),
      );

      expect(progress.from).toBe(WEEK[4]);
      expect(progress.trendChangeKg).toBeCloseTo(-0.3, 10);
      expect(progress.plannedChangeKg).toBeCloseTo((-0.5 * 3) / 7, 10);
      expect(progress.averageIntakeKcal).toBe(2100);
      expect(progress.averageTargetKcal).toBe(2200);
      expect(usableDays).toBe(7);
    });

    it('has the expenditure of today', () => {
      const rows = estimates(({ date }) =>
        date === TODAY ? { estimateKcal: 2700 } : {},
      );
      expect(
        checkInOf(facts({ estimates: rows })).progress.expenditure,
      ).toEqual(rows.at(-1));
    });

    it('leaves out what is not known', () => {
      const { progress } = checkInOf(
        facts({
          usableIntake: [],
          // The first weigh-in came in the middle of the week
          estimates: estimates(({ date }) =>
            date < WEEK[3] ? { trendWeightKg: null } : {},
          ),
        }),
      );

      expect(progress).toMatchObject({
        trendChangeKg: null,
        averageIntakeKcal: null,
        averageTargetKcal: null,
      });
    });
  });

  describe('the suggestion', () => {
    it('is worked out from expenditure and trend weight today', () => {
      const rows = estimates(({ date }) =>
        date === TODAY ? { estimateKcal: 3086, trendWeightKg: 73.2 } : {},
      );
      const goals = [{ ...LOSE, targetWeightKg: 70 }];

      expect(checkInOf(facts({ goals, estimates: rows })).suggestion).toEqual({
        kind: GoalKind.LOSE,
        // 505 / 9 = 56.1; (2,525 - 580 - 495) / 4 = 362.5
        targets: { kcal: 2525, proteinG: 145, fatG: 55, carbsG: 365 },
        warnings: [],
      });
    });

    it('goes by the goal of today, not the one the week had', () => {
      const goals = [
        LOSE,
        { ...LOSE, startsOn: TODAY, kind: GoalKind.GAIN, targetWeightKg: 90 },
      ];
      expect(checkInOf(facts({ goals })).suggestion).toMatchObject({
        kind: GoalKind.GAIN,
        // 2,759 + 550
        targets: { kcal: 3300 },
      });
    });

    it('comes while the estimate is updating too', () => {
      const rows = estimates(() => ({ state: EstimateState.UPDATING }));
      expect(reasonsOf({ estimates: rows })).toEqual([]);
    });

    it('needs 4 usable days in the week', () => {
      expect(reasonsOf({ usableIntake: eaten(WEEK.slice(0, 4)) })).toEqual([]);
      expect(reasonsOf({ usableIntake: eaten(WEEK.slice(0, 3)) })).toEqual([
        NoSuggestionReason.FEW_USABLE_DAYS,
      ]);
    });

    it('counts no day partly logged', () => {
      expect(
        reasonsOf({
          usableIntake: eaten(WEEK.slice(0, 3)),
          partlyLogged: new Set(WEEK.slice(3)),
        }),
      ).toEqual([NoSuggestionReason.FEW_USABLE_DAYS]);
    });

    it('needs an estimate that is not on pause today', () => {
      const pausedOn = (paused: CalendarDate) =>
        estimates(({ date }) =>
          date === paused ? { state: EstimateState.ON_PAUSE } : {},
        );
      expect(reasonsOf({ estimates: pausedOn(TODAY) })).toEqual([
        NoSuggestionReason.ON_PAUSE,
      ]);
      expect(reasonsOf({ estimates: pausedOn(SUNDAY) })).toEqual([]);
    });

    it('counts no estimate at all as on pause', () => {
      expect(reasonsOf({ estimates: [] })).toEqual([
        NoSuggestionReason.ON_PAUSE,
      ]);
    });

    it('says all that stands in its way, in words', () => {
      const { noSuggestion } = checkInOf(
        facts({
          usableIntake: eaten(WEEK.slice(0, 3)),
          estimates: estimates(() => ({ state: EstimateState.ON_PAUSE })),
        }),
      );
      expect(noSuggestion).toEqual([
        {
          reason: NoSuggestionReason.FEW_USABLE_DAYS,
          message:
            'A suggestion needs at least 4 usable days in the week, and this one has 3',
        },
        {
          reason: NoSuggestionReason.ON_PAUSE,
          message: 'Your estimate is on pause and waits for more data',
        },
      ]);
    });

    it('is not made of no calories', () => {
      const goals = [{ ...LOSE, speedKgPerWeek: 2.6 }];
      // 2,759 - 2,860
      expect(reasonsOf({ goals })).toEqual([
        NoSuggestionReason.NO_CALORIES_LEFT,
      ]);
    });
  });

  describe('at the target weight', () => {
    const at = (kind: GoalKind, targetWeightKg: number) =>
      checkInOf(facts({ goals: [{ ...LOSE, kind, targetWeightKg }] }));

    it.each([
      [GoalKind.LOSE, 80],
      [GoalKind.LOSE, 81],
      [GoalKind.GAIN, 80],
      [GoalKind.GAIN, 79],
    ])('proposes to maintain: %s to %d kg at 80 kg', (kind, targetWeightKg) => {
      expect(at(kind, targetWeightKg).suggestion).toEqual({
        kind: GoalKind.MAINTAIN,
        // 550 / 9 = 61.1; (2,750 - 640 - 540) / 4 = 392.5
        targets: { kcal: 2750, proteinG: 160, fatG: 60, carbsG: 395 },
        warnings: [],
      });
    });

    it.each([
      [GoalKind.LOSE, 79.9],
      [GoalKind.GAIN, 80.1],
    ])('not before it: %s to %d kg at 80 kg', (kind, targetWeightKg) => {
      expect(at(kind, targetWeightKg).suggestion).toMatchObject({ kind });
    });

    it('proposes no change of goal while maintaining at a target weight', () => {
      const goals = [
        { ...LOSE, kind: GoalKind.MAINTAIN, speedKgPerWeek: null },
      ];
      expect(checkInOf(facts({ goals })).suggestion).toMatchObject({
        kind: GoalKind.MAINTAIN,
        targets: { kcal: 2750 },
      });
    });

    it('goes by the trend weight as it is shown', () => {
      const rows = estimates(() => ({ trendWeightKg: 75.04 }));
      expect(checkInOf(facts({ estimates: rows })).suggestion).toMatchObject({
        kind: GoalKind.MAINTAIN,
      });
    });

    it('proposes nothing on pause either', () => {
      expect(
        reasonsOf({
          goals: [{ ...LOSE, targetWeightKg: 81 }],
          estimates: estimates(() => ({ state: EstimateState.ON_PAUSE })),
        }),
      ).toEqual([NoSuggestionReason.ON_PAUSE]);
    });
  });

  describe('the warnings', () => {
    // 1.2 kg is 1.5% of 80 kg; 2,759 - 1,320 = 1,439
    const fast = { ...LOSE, speedKgPerWeek: 1.2 };
    const linesOf = (goal: CheckInGoal) =>
      checkInOf(facts({ goals: [goal] })).suggestion?.warnings.map(
        ({ line }) => line,
      );

    it('name each line the suggestion crosses', () => {
      expect(linesOf(fast)).toEqual([
        WarningLine.LOSING_FAST,
        WarningLine.FAR_BELOW_EXPENDITURE,
        WarningLine.LOW_CALORIES,
      ]);
    });

    it('leave out the lines already accepted', () => {
      expect(
        linesOf({
          ...fast,
          acceptedLines: [
            WarningLine.LOSING_FAST,
            WarningLine.FAR_BELOW_EXPENDITURE,
          ],
        }),
      ).toEqual([WarningLine.LOW_CALORIES]);
    });
  });
});
