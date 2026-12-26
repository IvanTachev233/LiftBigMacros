import { KCAL_PER_KG } from '../expenditure/day';
import { Sex } from '../expenditure/starting-expenditure';

export enum GoalKind {
  GAIN = 'GAIN',
  LOSE = 'LOSE',
  MAINTAIN = 'MAINTAIN',
}

/** How the target calories are split (Q20) */
export enum MacroStyle {
  HIGH_CARB = 'HIGH_CARB',
  HIGH_PROTEIN = 'HIGH_PROTEIN',
  HIGH_FAT = 'HIGH_FAT',
  CUSTOM = 'CUSTOM',
}

/** The lines of Q23 that a goal can cross. They warn, and refuse nothing. */
export enum WarningLine {
  LOSING_FAST = 'LOSING_FAST',
  GAINING_FAST = 'GAINING_FAST',
  FAR_BELOW_EXPENDITURE = 'FAR_BELOW_EXPENDITURE',
  LOW_CALORIES = 'LOW_CALORIES',
}

// Where the lines are (ADR 0004). These three confirmed by Ivan, 2026-12-26
const FASTEST_LOSS_PERCENT_A_WEEK = 1;
const FASTEST_GAIN_PERCENT_A_WEEK = 0.5;
const FURTHEST_BELOW_EXPENDITURE_PERCENT = 25;
// Ivan, 2026-12-24 (ADR 0006)
const LOW_KCAL: Record<Sex, number> = {
  [Sex.MALE]: 1500,
  [Sex.FEMALE]: 1200,
};

interface MacroSplit {
  readonly proteinGPerKg: number;
  readonly fatPercent: number;
}

const SPLIT: Record<Exclude<MacroStyle, MacroStyle.CUSTOM>, MacroSplit> = {
  [MacroStyle.HIGH_CARB]: { proteinGPerKg: 2, fatPercent: 20 },
  [MacroStyle.HIGH_PROTEIN]: { proteinGPerKg: 2.4, fatPercent: 25 },
  [MacroStyle.HIGH_FAT]: { proteinGPerKg: 2, fatPercent: 40 },
};

const KCAL_STEP = 25;
const MACRO_STEP_G = 5;
const KCAL_PER_G = { protein: 4, fat: 9, carbs: 4 };
const DAYS_A_WEEK = 7;

export interface TargetGoal {
  readonly kind: GoalKind;
  /** Above 0, for gaining and losing alike; `null` when maintaining */
  readonly speedKgPerWeek: number | null;
  readonly macroStyle: MacroStyle;
  /** The user's own two figures, for the custom style only */
  readonly proteinGPerKg: number | null;
  readonly fatPercent: number | null;
}

/** What the targets are worked out from, on the day they start */
export interface TargetBasis {
  readonly expenditureKcal: number;
  readonly trendWeightKg: number;
}

/** What to eat in a day, the same every day of the week */
export interface Targets {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface GoalWarning {
  line: WarningLine;
  /** Names the line crossed. The app shows it. (draft — Ivan to confirm) */
  message: string;
}

/**
 * The targets of docs/spec.md, "Goal and targets". Nothing is capped (Q19), so
 * a high speed can give 0 kcal or less, which the caller has to refuse.
 */
export function targetsFor(goal: TargetGoal, basis: TargetBasis): Targets {
  const kcal = roundTo(
    KCAL_STEP,
    basis.expenditureKcal + kcalForWeightChange(goal),
  );
  const { proteinGPerKg, fatPercent } = splitOf(goal);
  const proteinG = roundTo(MACRO_STEP_G, proteinGPerKg * basis.trendWeightKg);
  const fatG = roundTo(
    MACRO_STEP_G,
    (kcal * fatPercent) / 100 / KCAL_PER_G.fat,
  );
  // What the rounded two leave, so that the grams add up to the calories as
  // closely as 5 g allows. Never below 0, also when those two alone come to
  // more than the calories (draft — Ivan to confirm)
  const leftKcal = kcal - proteinG * KCAL_PER_G.protein - fatG * KCAL_PER_G.fat;
  const carbsG = Math.max(
    0,
    roundTo(MACRO_STEP_G, leftKcal / KCAL_PER_G.carbs),
  );
  return { kcal, proteinG, fatG, carbsG };
}

/**
 * The lines that a goal and its target calories cross, none when they are
 * moderate. The two lines on calories look at the rounded target, the one the
 * user sees, and hold for a goal without a speed too
 * (draft — Ivan to confirm).
 */
export function warningsFor(
  { kind, speedKgPerWeek }: TargetGoal,
  targetKcal: number,
  { expenditureKcal, trendWeightKg, sex }: TargetBasis & { readonly sex: Sex },
): GoalWarning[] {
  const percentAWeek = ((speedKgPerWeek ?? 0) / trendWeightKg) * 100;
  const percentBelow = (1 - targetKcal / expenditureKcal) * 100;
  const lowKcal = LOW_KCAL[sex];

  const lines: (GoalWarning & { crossed: boolean })[] = [
    {
      line: WarningLine.LOSING_FAST,
      crossed:
        kind === GoalKind.LOSE && percentAWeek > FASTEST_LOSS_PERCENT_A_WEEK,
      message: `This means losing more than ${FASTEST_LOSS_PERCENT_A_WEEK}% of your body weight a week`,
    },
    {
      line: WarningLine.GAINING_FAST,
      crossed:
        kind === GoalKind.GAIN && percentAWeek > FASTEST_GAIN_PERCENT_A_WEEK,
      message: `This means gaining more than ${FASTEST_GAIN_PERCENT_A_WEEK}% of your body weight a week`,
    },
    {
      line: WarningLine.FAR_BELOW_EXPENDITURE,
      crossed: percentBelow > FURTHEST_BELOW_EXPENDITURE_PERCENT,
      message: `This target is more than ${FURTHEST_BELOW_EXPENDITURE_PERCENT}% below your expenditure`,
    },
    {
      line: WarningLine.LOW_CALORIES,
      crossed: targetKcal < lowKcal,
      message: `This target is under ${lowKcal.toLocaleString('en-GB')} kcal a day`,
    },
  ];
  return lines
    .filter(({ crossed }) => crossed)
    .map(({ line, message }) => ({ line, message }));
}

/** The kg a week that a goal plans: above 0 when gaining, below when losing */
export function plannedKgPerWeek({
  kind,
  speedKgPerWeek,
}: Pick<TargetGoal, 'kind' | 'speedKgPerWeek'>): number {
  const speed = speedKgPerWeek ?? 0;
  switch (kind) {
    case GoalKind.GAIN:
      return speed;
    case GoalKind.LOSE:
      return -speed;
    case GoalKind.MAINTAIN:
      return 0;
  }
}

/** Above 0 when gaining, below when losing (Q19) */
const kcalForWeightChange = (goal: TargetGoal) =>
  (plannedKgPerWeek(goal) * KCAL_PER_KG) / DAYS_A_WEEK;

function splitOf({
  macroStyle,
  proteinGPerKg,
  fatPercent,
}: TargetGoal): MacroSplit {
  if (macroStyle !== MacroStyle.CUSTOM) return SPLIT[macroStyle];
  if (proteinGPerKg === null || fatPercent === null) {
    throw new RangeError('The custom style needs figures for protein and fat');
  }
  return { proteinGPerKg, fatPercent };
}

const roundTo = (step: number, value: number) =>
  Math.round(value / step) * step;
