import { addDays, type DayInput } from './day';
import {
  estimateExpenditure,
  EXPENDITURE_DRIFT_KCAL,
  RANGE_WIDTH,
  type CountDaysTrial,
  type ExpenditureEstimate,
} from './expenditure-filter';
import type { History, HistoryOptions } from './testing/history-generator';
import {
  EVENT_DAY,
  GAP_LAST_DAY,
  gapCase,
  historyOf as judgedHistoryOf,
  LIMITS,
  RETURN_HISTORIES,
  seeds,
  STARTS,
  TRUE_KCAL,
  waterCase,
} from './testing/judged-cases';
import {
  differences,
  errorsKcal,
  largestAbsolute,
  mean,
  meanAbsolute,
} from './testing/measures';
import { createRandomStream } from './testing/seeded-random';

// The targets of ADR 0002 are in expenditure-filter.targets.spec.ts. The limits
// here are Claude's: (draft — Ivan to confirm).

const START_DATE = '2025-01-01';
/** 300 kcal from the truth, so no test hands the filter the answer. */
const [[, START_KCAL]] = STARTS;
const SEEDS = seeds(RETURN_HISTORIES);

/** The judged history, of seed 1 unless changed. */
function historyOf(changes: Partial<HistoryOptions> = {}): History {
  return judgedHistoryOf(changes.seed ?? 1, changes);
}

function estimate(
  days: readonly DayInput[],
  startKcal = START_KCAL,
): ExpenditureEstimate[] {
  return estimateExpenditure(days, { startKcal });
}

function kcalOf(estimates: readonly ExpenditureEstimate[]): number[] {
  return estimates.map((day) => day.estimateKcal);
}

function widthsOf(estimates: readonly ExpenditureEstimate[]): number[] {
  return estimates.map((day) => day.highKcal - day.lowKcal);
}

/** The indexes of the days on which the estimate is holding. */
function holdingDays(days: readonly DayInput[]): number[] {
  return estimate(days).flatMap((day, i) => (day.holding ? [i] : []));
}

/** The whole numbers from the first to the last, both included. */
function range(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Each day's change from the day before, for the days from first to last. */
function changes(
  kcal: readonly number[],
  first: number,
  last: number,
): number[] {
  return differences(kcal.slice(first, last + 1), kcal.slice(first - 1, last));
}

/** Takes days out altogether, as a caller without a row for them would. */
function leaveOut<T>(days: readonly T[], left: readonly number[]): T[] {
  return days.filter((_, i) => !left.includes(i));
}

describe('estimateExpenditure', () => {
  it('gives one estimate for every day given', () => {
    expect(estimate(historyOf().days)).toHaveLength(120);
  });

  it('starts from the figure given', () => {
    const { days } = historyOf();
    expect(kcalOf(estimate(days, 2200))[0]).toBe(2200);
    expect(kcalOf(estimate(days, 3100))[0]).toBe(3100);
  });

  it('works from the days so far, so a later day never changes an estimate', () => {
    const { days } = historyOf();
    expect(estimate(days.slice(0, 70))).toEqual(estimate(days).slice(0, 70));
  });

  it('gives the same estimates whether missing days are null or left out', () => {
    const gone = range(40, 49);
    const { days } = historyOf({
      removeIntake: { kind: 'days', days: gone },
      removeWeighIns: { kind: 'days', days: gone },
    });
    expect(estimate(leaveOut(days, gone))).toEqual(
      leaveOut(estimate(days), gone),
    );
  });

  it('counts a missing intake day as an average recent day, not as nothing eaten, a day at maintenance or the average of the whole history', () => {
    // Intake goes from 3,000 to 2,000 on day 60; every third day is missing
    // from day 90. With no noise the estimate should come back to the truth.
    // By arithmetic, maintenance would settle near 2,750, nothing eaten near
    // 1,850 and the average of the whole history near 2,600.
    const days = 240;
    const { days: input } = historyOf({
      days,
      scaleNoiseKg: 0,
      intake: {
        kind: 'series',
        kcal: range(0, days - 1).map((i) => (i < 60 ? 3000 : 2000)),
      },
      removeIntake: {
        kind: 'days',
        days: range(90, days - 1).filter((i) => i % 3 === 0),
      },
    });
    const settled = kcalOf(estimate(input)).slice(210);
    expect(settled).toHaveLength(30);
    expect(Math.abs(mean(settled) - TRUE_KCAL)).toBeLessThan(50);
  });

  // The limit is Ivan's, 2026-12-24. Started 300 kcal too high only: started too
  // low, 1 case of the 40 moves 185 kcal, which ADR 0002 leaves open.
  it('moves less than 75 kcal for one weigh-in 7 kg too high or too low', () => {
    const TYPO_DAY = 60;
    const farthest = SEEDS.flatMap((seed) =>
      [7, -7].map((offsetKg) => {
        // A water event of one day is a single wrong weigh-in.
        const typo = { startDay: TYPO_DAY, buildDays: 1, lastDay: TYPO_DAY };
        const { days } = historyOf({
          seed,
          waterEvent: { ...typo, offsetKg },
        });
        return largestAbsolute(
          differences(
            kcalOf(estimate(days)),
            kcalOf(estimate(historyOf({ seed }).days)),
          ),
        );
      }),
    );
    expect(Math.max(...farthest)).toBeLessThan(LIMITS.wildWeighIn);
  });

  // The shift rule must leave a real, steady change of weight alone. Both begin
  // on day 60 and move the weight by about 0.45 kg a week.
  // (draft — Ivan to confirm)
  describe.each([
    ['falls', -500],
    ['climbs', 500],
  ])('when weight %s steadily from mid-history', (_way, balanceKcal) => {
    const CHANGE_DAY = 60;

    it('keeps a mean absolute error under 100 kcal when the food log explains it', () => {
      const errors = SEEDS.flatMap((seed) => {
        const history = historyOf({
          seed,
          intake: {
            kind: 'series',
            kcal: range(0, 119).map((i) =>
              i < CHANGE_DAY ? TRUE_KCAL : TRUE_KCAL + balanceKcal,
            ),
          },
        });
        return errorsKcal((days) => kcalOf(estimate(days)), history).slice(
          CHANGE_DAY,
        );
      });
      expect(meanAbsolute(errors)).toBeLessThan(100);
    });

    it('comes within 150 kcal of the new expenditure in 35 days when that explains it, as the mean of 100 histories', () => {
      const newKcal = TRUE_KCAL - balanceKcal;
      const estimates = range(1, 100).map((seed) => {
        const { days } = historyOf({
          seed,
          expenditure: {
            kind: 'step',
            fromKcal: TRUE_KCAL,
            toKcal: newKcal,
            stepDay: CHANGE_DAY,
          },
        });
        return kcalOf(estimate(days))[CHANGE_DAY + 35];
      });
      expect(Math.abs(mean(estimates) - newKcal)).toBeLessThan(150);
    });
  });

  describe('holding (Q22)', () => {
    // Days before the first one given have no intake and no weigh-in, so every
    // history starts by holding until it has four usable days behind it.
    // (draft — Ivan to confirm)
    const OPENING = [0, 1, 2, 3];

    it('holds for the first 4 days of a history with nothing missing', () => {
      expect(holdingDays(historyOf().days)).toEqual(OPENING);
    });

    it('does not hold without intake on 3 of the 7 days before', () => {
      const { days } = historyOf({
        removeIntake: { kind: 'days', days: [44, 45, 46] },
      });
      expect(holdingDays(days)).toEqual(OPENING);
    });

    it('holds without intake on 4 of the 7 days before, until one leaves the 7 days', () => {
      const { days } = historyOf({
        removeIntake: { kind: 'days', days: [43, 44, 45, 46] },
      });
      expect(holdingDays(days)).toEqual([...OPENING, 47, 48, 49, 50]);
    });

    it('counts days without intake that are not next to each other', () => {
      const { days } = historyOf({
        removeIntake: { kind: 'days', days: [40, 42, 44, 46] },
      });
      expect(holdingDays(days)).toEqual([...OPENING, 47]);
    });

    it('does not hold with 2 weigh-ins in the last 14 days, and holds with 1', () => {
      // The last weigh-ins before the gap are on days 39 and 40. Day 52 is the
      // last with both in its 14 days, and day 61 the first with two new ones.
      const { days } = historyOf({
        removeWeighIns: { kind: 'range', firstDay: 41, lastDay: 59 },
      });
      expect(holdingDays(days)).toEqual([...OPENING, ...range(53, 60)]);
    });

    it('counts calendar days, not the days given', () => {
      const gone = range(43, 46);
      const { days } = historyOf();
      const flags = estimate(leaveOut(days, gone)).map((day) => day.holding);
      // Day 47 is at index 43. Days 47 to 50 have 4 missing in the 7 before.
      expect(flags.slice(41, 48)).toEqual([
        false,
        false,
        true,
        true,
        true,
        true,
        false,
      ]);
    });

    it('stays on the starting figure while the first days hold', () => {
      const opening = kcalOf(estimate(historyOf().days)).slice(0, 5);
      expect(opening.slice(0, 4)).toEqual([
        START_KCAL,
        START_KCAL,
        START_KCAL,
        START_KCAL,
      ]);
      expect(opening[4]).not.toBe(START_KCAL);
    });

    // Today's intake is never usable, so the 7 days of intake end yesterday.
    // Ivan, 2026-12-24.
    it('never changes a day by its own intake, on any day of a history with gaps', () => {
      const { days } = historyOf({
        removeIntake: { kind: 'random', fraction: 0.4 },
        removeWeighIns: { kind: 'random', fraction: 0.3 },
      });
      const estimates = estimate(days);
      days.forEach((day, i) => {
        const changed = [
          ...days.slice(0, i),
          { ...day, intakeKcal: day.intakeKcal === null ? 4000 : null },
        ];
        expect(estimate(changed)[i]).toEqual(estimates[i]);
      });
    });

    describe('today, the last day of a history, whose intake is not usable yet', () => {
      const TODAY = 60;
      const upToToday = (
        withoutIntake: readonly number[],
        changed: Partial<HistoryOptions> = {},
      ) =>
        historyOf({
          ...changed,
          days: TODAY + 1,
          removeIntake: { kind: 'days', days: [...withoutIntake, TODAY] },
        }).days;
      const holdsToday = (days: readonly DayInput[]) =>
        estimate(days)[TODAY].holding;

      it('does not hold when every day up to yesterday is logged', () => {
        expect(holdsToday(upToToday([]))).toBe(false);
      });

      it('does not hold without intake on 3 of the 7 days before today', () => {
        expect(holdsToday(upToToday([57, 58, 59]))).toBe(false);
      });

      it('holds without intake on 4 of the 7 days before today', () => {
        // Day 53 is the first of the 7.
        expect(holdsToday(upToToday([53, 55, 57, 59]))).toBe(true);
      });

      it.each([
        ['3', [57, 58, 59]],
        ['4', [53, 55, 57, 59]],
      ])(
        'gives the same estimate once its own intake is known, without intake on %s of the 7 days before',
        (_count, withoutIntake) => {
          const days = upToToday(withoutIntake);
          const known = days.map((day, i) =>
            i === TODAY ? { ...day, intakeKcal: 4000 } : day,
          );
          expect(estimate(known)[TODAY]).toEqual(estimate(days)[TODAY]);
        },
      );

      it('counts a weigh-in entered today in the 14 days', () => {
        // Day 47 is the first of the 14, and day 50 has the only other weigh-in.
        // That the 14 include today: (draft — Ivan to confirm).
        const without = range(40, 59).filter((i) => i !== 50);
        const holdsWithout = (gone: readonly number[]) =>
          holdsToday(
            upToToday([], { removeWeighIns: { kind: 'days', days: gone } }),
          );
        expect(holdsWithout(without)).toBe(false);
        expect(holdsWithout([...without, TODAY])).toBe(true);
      });
    });

    const GAP = { kind: 'range', firstDay: 60, lastDay: 89 } as const;
    // On the days without intake the user in fact eats 1,000 kcal less, so the
    // weight that comes back is not the one the filter expects.
    const intake: HistoryOptions['intake'] = {
      kind: 'series',
      kcal: range(0, 119).map((i) => (i >= 60 && i <= 89 ? 1500 : TRUE_KCAL)),
    };
    const gaps: [string, Partial<HistoryOptions>][] = [
      ['30 days without intake', { intake, removeIntake: GAP }],
      ['30 days without weigh-ins', { removeWeighIns: GAP }],
      [
        '30 days without either',
        { intake, removeIntake: GAP, removeWeighIns: GAP },
      ],
    ];

    describe.each(gaps)('over %s', (_gap, changed) => {
      const estimatesOf = (seed: number) =>
        estimate(historyOf({ ...changed, seed }).days);

      /** The days holding in or just after the gap, which are in one run. */
      const holdOf = (estimates: readonly ExpenditureEstimate[]) => {
        const held = estimates.flatMap((day, i) =>
          i >= 60 && day.holding ? [i] : [],
        );
        expect(held.length).toBeGreaterThan(14);
        expect(held).toEqual(range(held[0], held[held.length - 1]));
        return { first: held[0], last: held[held.length - 1] };
      };

      it('does not move while holding', () => {
        for (const seed of SEEDS) {
          const estimates = estimatesOf(seed);
          const { first, last } = holdOf(estimates);
          const kcal = kcalOf(estimates);
          expect(kcal.slice(first, last + 1)).toEqual(
            new Array<number>(last - first + 1).fill(kcal[first - 1]),
          );
        }
      });

      it('changes by less than 75 kcal a day in the week after holding ends', () => {
        const largest = SEEDS.map((seed) => {
          const estimates = estimatesOf(seed);
          const { last } = holdOf(estimates);
          return largestAbsolute(
            changes(kcalOf(estimates), last + 1, last + 7),
          );
        });
        expect(Math.max(...largest)).toBeLessThan(LIMITS.return);
      });

      it('has a range that widens, and never narrows, while holding', () => {
        const estimates = estimatesOf(1);
        const { first, last } = holdOf(estimates);
        const widths = widthsOf(estimates);
        expect(
          Math.min(...changes(widths, first + 1, last)),
        ).toBeGreaterThanOrEqual(0);
        expect(widths[last]).toBeGreaterThan(widths[first]);
      });
    });
  });

  // ADR 0002 asks that the estimate stays still here, as Ivan reworded it on
  // 2026-12-24. The flag of Q22 stays off: after 10 days without a weigh-in the
  // last 14 days still have 4.
  describe('over 10 days without weigh-ins after daily ones', () => {
    const [FIRST, LAST] = [EVENT_DAY, GAP_LAST_DAY];
    const estimatesOf = (seed: number) =>
      estimate(historyOf({ ...gapCase, seed }).days);

    it('does not move during the gap, though the flag of Q22 stays off', () => {
      for (const seed of SEEDS) {
        const estimates = estimatesOf(seed);
        const kcal = kcalOf(estimates);
        expect(kcal.slice(FIRST, LAST + 1)).toEqual(
          new Array<number>(10).fill(kcal[FIRST - 1]),
        );
        const flags = estimates.slice(FIRST, LAST + 2).map((d) => d.holding);
        expect(flags).toEqual(new Array<boolean>(11).fill(false));
      }
    });

    it('changes by less than 75 kcal on the weigh-in that ends the gap, in the worst of 20 histories', () => {
      const onReturn = SEEDS.map(
        (seed) => changes(kcalOf(estimatesOf(seed)), LAST + 1, LAST + 1)[0],
      );
      expect(largestAbsolute(onReturn)).toBeGreaterThan(0);
      expect(largestAbsolute(onReturn)).toBeLessThan(LIMITS.return);
    });
  });

  // It goes away with the trial, once Ivan has chosen.
  describe('the trial of rules that count days (M1i)', () => {
    const estimateCounting = (
      days: readonly DayInput[],
      countDays: CountDaysTrial,
    ) => estimateExpenditure(days, { startKcal: START_KCAL }, countDays);

    it.each<CountDaysTrial>([
      { cap: true },
      { shift: true },
      { cap: true, shift: true },
    ])(
      'changes nothing when there is a weigh-in every day, with %j',
      (trial) => {
        // Chosen to set off the two rules: water that stays off the shift rule,
        // wild weigh-ins and intake back after 100 days the cap.
        const cases: Partial<HistoryOptions>[] = [
          waterCase,
          { scaleNoiseKg: 5 },
          { removeIntake: { kind: 'range', firstDay: 5, lastDay: 104 } },
        ];
        for (const changed of cases) {
          for (const seed of SEEDS) {
            const { days } = historyOf({ ...changed, seed });
            expect(estimateCounting(days, trial)).toEqual(estimate(days));
          }
        }
      },
    );

    it.each<CountDaysTrial>([{ shift: true }, { cap: true, shift: true }])(
      'counts calendar days, not the days given, with %j',
      (trial) => {
        // 3 kg less on days 60, 62 and 64, and nothing at all on 61 and 63:
        // 3 rows in a row when those are left out, but 5 days.
        const empty = [61, 63];
        const days = range(0, 70).map((i) => ({
          date: addDays(START_DATE, i),
          scaleWeightKg: empty.includes(i) ? null : i < 60 ? 75 : 72,
          intakeKcal: empty.includes(i) ? null : TRUE_KCAL,
        }));
        const estimates = estimateCounting(days, trial);
        expect(estimateCounting(leaveOut(days, empty), trial)).toEqual(
          leaveOut(estimates, empty),
        );
        expect(estimates).not.toEqual(estimate(days));
      },
    );

    // A year of weigh-ins at 75 kg without intake holds the estimate, while its
    // range widens so far that only the cap limits the first move after it.
    // Intake is back for 4 days before BACK, which is the first day not to hold.
    // Food at the estimate itself keeps 75 kg the prediction, so 1 kg more on
    // BACK takes the estimate down by just what the cap allows.
    describe.each([1, 2, 3])('on a weigh-in %i days after the last', (gap) => {
      const BACK = 369;
      const days = range(0, BACK).map((i) => ({
        date: addDays(START_DATE, i),
        scaleWeightKg: i === BACK ? 76 : i > BACK - gap && i < BACK ? null : 75,
        intakeKcal: i < BACK - 4 ? null : START_KCAL,
      }));

      it.each<[string, CountDaysTrial, number]>([
        ['70 kcal, counting weigh-ins', {}, 70],
        ['70 kcal, when only the shift rule counts days', { shift: true }, 70],
        ['70 kcal for each day, counting days', { cap: true }, 70 * gap],
      ])('moves %s', (_moves, trial, kcal) => {
        const estimates = kcalOf(estimateCounting(days, trial));
        expect(estimates[BACK - 1]).toBe(START_KCAL);
        expect(estimates[BACK]).toBeCloseTo(START_KCAL - kcal, 6);
      });
    });

    // 75 kg and food without noise, then 3 kg less from day 60 on. When the
    // shift rule takes that for water, the estimate goes back to day 59's.
    describe('after three weigh-ins far off the same way', () => {
      const backTo59 = (offDays: readonly number[], trial: CountDaysTrial) => {
        const last = offDays[offDays.length - 1];
        const days = range(0, last).map((i) => ({
          date: addDays(START_DATE, i),
          scaleWeightKg: i < 60 ? 75 : offDays.includes(i) ? 72 : null,
          intakeKcal: TRUE_KCAL,
        }));
        const kcal = kcalOf(estimateCounting(days, trial));
        expect(kcal[last - 1]).not.toBe(kcal[59]);
        return kcal[last] === kcal[59];
      };

      it('takes them for water when they are within 4 days, counting either', () => {
        expect(backTo59([60, 61, 63], {})).toBe(true);
        expect(backTo59([60, 61, 63], { shift: true })).toBe(true);
      });

      it.each([[[60, 62, 64]], [[60, 61, 64]], [[60, 63, 67]]])(
        'takes them for water on days %j, over more than 4 days, counting weigh-ins but not counting days',
        (offDays) => {
          expect(backTo59(offDays, {})).toBe(true);
          expect(backTo59(offDays, { cap: true })).toBe(true);
          expect(backTo59(offDays, { shift: true })).toBe(false);
        },
      );
    });
  });

  describe('range', () => {
    // Pooled over days 29 to 120 of 100 histories.
    const shareInside = (changed: (seed: number) => Partial<HistoryOptions>) =>
      mean(
        seeds(100).flatMap((seed) => {
          const { days, truth } = historyOf({ ...changed(seed), seed });
          return estimate(days)
            .map(({ lowKcal, highKcal }, i) => {
              const { expenditureKcal } = truth[i];
              return lowKcal <= expenditureKcal && expenditureKcal <= highKcal
                ? 1
                : 0;
            })
            .slice(28);
        }),
      );

    /** Changes by up to 35 kcal a day either way: about 110 kcal in a month. */
    const wandering = (seed: number): HistoryOptions['expenditure'] => {
      const random = createRandomStream(seed, 'wandering expenditure');
      let kcal = TRUE_KCAL;
      return {
        kind: 'series',
        kcal: range(0, 119).map(() => (kcal += 35 * (2 * random() - 1))),
      };
    };

    it('holds the truth on 85% to 95% of days when expenditure wanders, for the 90% it claims', () => {
      const share = shareInside((seed) => ({ expenditure: wandering(seed) }));
      expect(share).toBeGreaterThan(0.85);
      expect(share).toBeLessThan(0.95);
    });

    it('holds the truth on at least 90% of days when expenditure is constant', () => {
      expect(shareInside(() => ({}))).toBeGreaterThanOrEqual(0.9);
    });

    it('holds the truth on under 40% of the first 21 days after a step of 300 kcal', () => {
      const stepDay = 60;
      const inside = range(1, 100).flatMap((seed) => {
        const { days, truth } = historyOf({
          seed,
          expenditure: {
            kind: 'step',
            fromKcal: TRUE_KCAL,
            toKcal: TRUE_KCAL + 300,
            stepDay,
          },
        });
        const estimates = estimate(days);
        return range(stepDay, stepDay + 20).map((i) =>
          estimates[i].lowKcal <= truth[i].expenditureKcal &&
          truth[i].expenditureKcal <= estimates[i].highKcal
            ? 1
            : 0,
        );
      });
      expect(mean(inside)).toBeLessThan(0.4);
    });

    it('is as wide after a shift as before its first weigh-in, with the drift since', () => {
      // Weight and food without noise, then 2 kg less from day 60 on. The third
      // weigh-in that is far off, on day 62, is taken for water.
      const FIRST_OFF = 60;
      const days = range(0, 70).map((i) => ({
        date: addDays(START_DATE, i),
        scaleWeightKg: i < FIRST_OFF ? 75 : 73,
        intakeKcal: TRUE_KCAL,
      }));
      const estimates = estimate(days);
      const varianceOn = (i: number) =>
        ((estimates[i].highKcal - estimates[i].estimateKcal) / RANGE_WIDTH) **
        2;
      const before = FIRST_OFF - 1;
      const shift = FIRST_OFF + 2;
      expect(estimates[shift - 1].estimateKcal).not.toBe(
        estimates[before].estimateKcal,
      );
      expect(estimates[shift].estimateKcal).toBe(
        estimates[before].estimateKcal,
      );
      expect(varianceOn(shift)).toBeCloseTo(
        varianceOn(before) + 3 * EXPENDITURE_DRIFT_KCAL ** 2,
        6,
      );
    });

    it('narrows when every weigh-in is exactly as predicted', () => {
      const days = range(0, 28).map((i) => ({
        date: addDays(START_DATE, i),
        scaleWeightKg: 75,
        intakeKcal: START_KCAL,
      }));
      const estimates = estimate(days);
      expect(new Set(kcalOf(estimates))).toEqual(new Set([START_KCAL]));
      const widths = widthsOf(estimates);
      expect(widths[28]).toBeLessThan(widths[0]);
    });

    it('narrows as the history grows', () => {
      const widths = widthsOf(estimate(historyOf().days));
      expect(widths[28]).toBeLessThan(widths[0]);
    });

    it('is wider with a third of the intake days missing', () => {
      const third = range(0, 119).filter((i) => i % 3 === 0);
      const { days } = historyOf({
        removeIntake: { kind: 'days', days: third },
      });
      const full = widthsOf(estimate(historyOf().days)).slice(28);
      expect(mean(widthsOf(estimate(days)).slice(28))).toBeGreaterThan(
        mean(full),
      );
    });
  });

  describe('never gives NaN, an infinite value or a negative number', () => {
    const all = { kind: 'random', fraction: 1 } as const;
    const cases: [string, readonly DayInput[]][] = [
      ['one day', historyOf({ days: 1 }).days],
      [
        'one day with nothing on it',
        [{ date: START_DATE, scaleWeightKg: null, intakeKcal: null }],
      ],
      ['no weigh-ins at all', historyOf({ removeWeighIns: all }).days],
      ['no intake at all', historyOf({ removeIntake: all }).days],
      [
        'neither weigh-ins nor intake',
        historyOf({ removeWeighIns: all, removeIntake: all }).days,
      ],
      [
        'one weigh-in in 20 days',
        historyOf({
          removeWeighIns: {
            kind: 'days',
            days: range(0, 119).filter((i) => i % 20 !== 0),
          },
        }).days,
      ],
      [
        'a gap of 200 days left out',
        leaveOut(historyOf({ days: 300 }).days, range(50, 249)),
      ],
      [
        'a gap of 10 years left out',
        historyOf().days.map((day, i) =>
          i < 60 ? day : { ...day, date: addDays(day.date, 3650) },
        ),
      ],
      ['±50 kg of noise', historyOf({ scaleNoiseKg: 50 }).days],
      [
        'nothing eaten and a weight that stays, which points to 0 kcal spent',
        historyOf({
          days: 365,
          expenditure: { kind: 'constant', kcal: 0 },
          intake: { kind: 'constant', kcal: 0 },
        }).days,
      ],
      [
        'a weight that climbs faster than the food allows',
        range(0, 119).map((i) => ({
          date: addDays(START_DATE, i),
          scaleWeightKg: 75 + i * 0.5,
          intakeKcal: 1000,
        })),
      ],
    ];

    it('gives nothing for no days', () => {
      expect(estimate([])).toEqual([]);
    });

    it.each(cases)('with %s', (_case, days) => {
      const estimates = estimate(days);
      expect(estimates).toHaveLength(days.length);
      for (const { lowKcal, estimateKcal, highKcal } of estimates) {
        expect(lowKcal).toBeGreaterThanOrEqual(0);
        expect(estimateKcal).toBeGreaterThanOrEqual(lowKcal);
        expect(highKcal).toBeGreaterThanOrEqual(estimateKcal);
        expect(highKcal).toBeLessThan(Infinity);
      }
    });

    it.each([
      ['weigh-ins', { removeWeighIns: all }],
      ['intake', { removeIntake: all }],
    ])('and holds on the starting figure without any %s', (_case, changed) => {
      const estimates = estimate(historyOf(changed).days);
      expect(new Set(kcalOf(estimates))).toEqual(new Set([START_KCAL]));
      expect(estimates.every((day) => day.holding)).toBe(true);
    });
  });

  describe('input it refuses', () => {
    const withDay = (changed: Partial<DayInput>): DayInput[] =>
      historyOf({ days: 3 }).days.map((day, i) =>
        i === 1 ? { ...day, ...changed } : day,
      );

    // The `pg` driver gives `numeric` columns as strings.
    const text = '75.2' as unknown as number;

    it.each<[string, Partial<DayInput>]>([
      ['a scale weight of NaN', { scaleWeightKg: NaN }],
      ['an infinite scale weight', { scaleWeightKg: Infinity }],
      ['a scale weight as a string', { scaleWeightKg: text }],
      ['an intake of NaN', { intakeKcal: NaN }],
      ['an infinite intake', { intakeKcal: Infinity }],
      ['an intake as a string', { intakeKcal: text }],
      ['an intake below 0', { intakeKcal: -1 }],
    ])('rejects %s and names the day', (_case, changed) => {
      const estimating = () => estimate(withDay(changed));
      expect(estimating).toThrow(RangeError);
      expect(estimating).toThrow('2025-01-02');
    });

    it.each([NaN, Infinity, 0, -2500, '2500' as unknown as number])(
      'rejects %p as a starting figure, even for no days',
      (startKcal) => {
        expect(() => estimate([], startKcal)).toThrow(RangeError);
      },
    );

    it('rejects days out of order and the same day twice', () => {
      const [first, second, third] = historyOf({ days: 3 }).days;
      expect(() => estimate([first, third, second])).toThrow(RangeError);
      expect(() => estimate([first, second, second])).toThrow(RangeError);
    });
  });
});
