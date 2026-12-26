import { Sex } from '../expenditure/starting-expenditure';
import {
  GoalKind,
  MacroStyle,
  targetsFor,
  warningsFor,
  WarningLine,
  type TargetGoal,
} from './targets';

const maintain: TargetGoal = {
  kind: GoalKind.MAINTAIN,
  speedKgPerWeek: null,
  macroStyle: MacroStyle.HIGH_CARB,
  proteinGPerKg: null,
  fatPercent: null,
};
const lose = (speedKgPerWeek: number): TargetGoal => ({
  ...maintain,
  kind: GoalKind.LOSE,
  speedKgPerWeek,
});
const gain = (speedKgPerWeek: number): TargetGoal => ({
  ...maintain,
  kind: GoalKind.GAIN,
  speedKgPerWeek,
});

// The figures of the examples in docs/spec.md, "Goal and targets"
const EXAMPLE = { expenditureKcal: 3086, trendWeightKg: 73.2 };

describe('targetsFor', () => {
  it("gives the spec's example of losing 0.5 kg a week", () => {
    expect(targetsFor(lose(0.5), EXAMPLE).kcal).toBe(2525);
  });

  it("gives the spec's example of maintaining with high carb", () => {
    expect(targetsFor(maintain, EXAMPLE)).toEqual({
      kcal: 3075,
      proteinG: 145,
      fatG: 70,
      carbsG: 465,
    });
  });

  it('adds when gaining what it takes off when losing', () => {
    const basis = { expenditureKcal: 2500, trendWeightKg: 80 };
    // 0.25 x 7,700 / 7 = 275
    expect(targetsFor(gain(0.25), basis).kcal).toBe(2775);
    expect(targetsFor(lose(0.25), basis).kcal).toBe(2225);
  });

  it.each([
    [2512.4, 2500],
    [2512.5, 2525],
    [2537.4, 2525],
  ])('rounds %d kcal to %d', (expenditureKcal, kcal) => {
    expect(targetsFor(maintain, { ...EXAMPLE, expenditureKcal }).kcal).toBe(
      kcal,
    );
  });

  // At 80 kg and 2,500 kcal; fat is 9 kcal a gram, the others 4
  it.each([
    // 2.0 x 80; 500 / 9 = 55.6; (2,500 - 640 - 495) / 4 = 341.25
    [MacroStyle.HIGH_CARB, { proteinG: 160, fatG: 55, carbsG: 340 }],
    // 2.4 x 80 = 192; 625 / 9 = 69.4; (2,500 - 760 - 630) / 4 = 277.5
    [MacroStyle.HIGH_PROTEIN, { proteinG: 190, fatG: 70, carbsG: 280 }],
    // 2.0 x 80; 1,000 / 9 = 111.1; (2,500 - 640 - 990) / 4 = 217.5
    [MacroStyle.HIGH_FAT, { proteinG: 160, fatG: 110, carbsG: 220 }],
  ])('splits the calories by the style %s', (macroStyle, macros) => {
    expect(
      targetsFor(
        { ...maintain, macroStyle },
        { expenditureKcal: 2500, trendWeightKg: 80 },
      ),
    ).toEqual({ kcal: 2500, ...macros });
  });

  it("splits them by the user's own figures with the custom style", () => {
    expect(
      targetsFor(
        {
          ...maintain,
          macroStyle: MacroStyle.CUSTOM,
          proteinGPerKg: 1.5,
          fatPercent: 30,
        },
        { expenditureKcal: 2500, trendWeightKg: 80 },
      ),
      // 120; 750 / 9 = 83.3; (2,500 - 480 - 765) / 4 = 313.75
    ).toEqual({ kcal: 2500, proteinG: 120, fatG: 85, carbsG: 315 });
  });

  it('leaves no carbs, and not less, when protein and fat take it all', () => {
    const { carbsG } = targetsFor(
      { ...maintain, macroStyle: MacroStyle.HIGH_PROTEIN },
      { expenditureKcal: 1500, trendWeightKg: 150 },
    );
    expect(carbsG).toBe(0);
  });

  it('caps nothing: a speed can leave no calories at all', () => {
    const basis = { expenditureKcal: 2000, trendWeightKg: 80 };
    expect(targetsFor(lose(3), basis).kcal).toBe(-1300);
  });
});

describe('warningsFor', () => {
  const linesFor = (
    goal: TargetGoal,
    expenditureKcal: number,
    trendWeightKg: number,
    sex = Sex.MALE,
  ) => {
    const basis = { expenditureKcal, trendWeightKg, sex };
    const { kcal } = targetsFor(goal, basis);
    return warningsFor(goal, kcal, basis).map(({ line }) => line);
  };

  it.each([
    ['maintaining', maintain],
    ['losing 0.5 kg a week', lose(0.5)],
    ['gaining 0.25 kg a week', gain(0.25)],
  ])('has nothing to say about %s', (_, goal) => {
    for (const sex of [Sex.MALE, Sex.FEMALE]) {
      expect(linesFor(goal, 2800, 80, sex)).toEqual([]);
    }
  });

  it('names losing over 1% of body weight a week, alone', () => {
    // 0.6 kg is 1% of 60; the target is 2,425 against 2,400 for the 25%
    expect(linesFor(lose(0.7), 3200, 60)).toEqual([WarningLine.LOSING_FAST]);
    expect(linesFor(lose(0.6), 3200, 60)).toEqual([]);
  });

  it('names gaining over 0.5% of body weight a week, alone', () => {
    // 0.35 kg is 0.5% of 70
    expect(linesFor(gain(0.36), 2800, 70)).toEqual([WarningLine.GAINING_FAST]);
    expect(linesFor(gain(0.35), 2800, 70)).toEqual([]);
  });

  it('names a target over 25% below expenditure, alone', () => {
    // 25% below 2,200 is 1,650: 0.5 kg a week is exactly there
    expect(linesFor(lose(0.5), 2200, 120)).toEqual([]);
    expect(linesFor(lose(0.55), 2200, 120)).toEqual([
      WarningLine.FAR_BELOW_EXPENDITURE,
    ]);
  });

  it('names a target under 1,500 kcal for a man, alone', () => {
    // 1,830 - 330 = 1,500, and 1,800 - 330 = 1,470, shown as 1,475
    expect(linesFor(lose(0.3), 1830, 80)).toEqual([]);
    expect(linesFor(lose(0.3), 1800, 80)).toEqual([WarningLine.LOW_CALORIES]);
  });

  it('names a target under 1,200 kcal for a woman, alone', () => {
    // 1,420 - 220 = 1,200, and 1,400 - 220 = 1,180, shown as 1,175
    expect(linesFor(lose(0.2), 1420, 60, Sex.FEMALE)).toEqual([]);
    expect(linesFor(lose(0.2), 1400, 60, Sex.FEMALE)).toEqual([
      WarningLine.LOW_CALORIES,
    ]);
  });

  it('warns a man about 1,300 kcal and not a woman', () => {
    const basis = { expenditureKcal: 1575, trendWeightKg: 60 };
    expect(targetsFor(lose(0.25), basis).kcal).toBe(1300);

    expect(linesFor(lose(0.25), 1575, 60, Sex.MALE)).toEqual([
      WarningLine.LOW_CALORIES,
    ]);
    expect(linesFor(lose(0.25), 1575, 60, Sex.FEMALE)).toEqual([]);
  });

  it('warns about a low target of a goal without a speed too', () => {
    expect(linesFor(maintain, 1400, 60)).toEqual([WarningLine.LOW_CALORIES]);
  });

  it.each([57, 58, 70, 110, 114])(
    'takes a speed of exactly 1%% of %d kg for not over it',
    (trendWeightKg) => {
      expect(linesFor(lose(trendWeightKg / 100), 6000, trendWeightKg)).toEqual(
        [],
      );
    },
  );

  it('names every line crossed, with its figure', () => {
    const basis = { expenditureKcal: 2000, trendWeightKg: 80 };
    const warn = (goal: TargetGoal, sex: Sex) =>
      warningsFor(goal, targetsFor(goal, basis).kcal, { ...basis, sex });

    expect(warn(lose(1), Sex.MALE)).toEqual([
      {
        line: WarningLine.LOSING_FAST,
        message: 'This means losing more than 1% of your body weight a week',
      },
      {
        line: WarningLine.FAR_BELOW_EXPENDITURE,
        message: 'This target is more than 25% below your expenditure',
      },
      {
        line: WarningLine.LOW_CALORIES,
        message: 'This target is under 1,500 kcal a day',
      },
    ]);
    expect(warn(lose(1), Sex.FEMALE).at(-1)?.message).toBe(
      'This target is under 1,200 kcal a day',
    );
    expect(warn(gain(1), Sex.MALE)).toEqual([
      {
        line: WarningLine.GAINING_FAST,
        message: 'This means gaining more than 0.5% of your body weight a week',
      },
    ]);
  });
});
