import {
  Basis,
  FAST_PERCENT,
  GoalKind,
  LOW_KCAL,
  MacroSplit,
  MacroStyle,
  SPLITS,
  WarningLine,
  linesCrossed,
  targetKcal,
  targetsOf,
} from '../../core/goal-rules';
import { GoalChoice } from '../../core/goals.service';
import { Values, roundTo } from '../../core/nutrition';
import { typedNumber } from '../../core/typed-number';
import { weightText } from '../trends/weight-text';
import { plainNumber } from './goal-text';

export type SpeedField = 'kgAWeek' | 'percentAWeek' | 'kgAMonth' | 'percentAMonth';

/** What was chosen and typed so far */
export interface GoalForm {
  kind: GoalKind | null;
  /** One for each kind, so that looking at another keeps what was typed */
  targets: Record<GoalKind, string>;
  /** In kg a week, to two places; null while what is typed is refused */
  speed: number | null;
  /** The speed field that is being typed in, which keeps its text while the others follow */
  typing: { field: SpeedField; text: string } | null;
  style: MacroStyle | null;
  protein: string;
  fat: string;
}

const MIN_TARGET_KG = 35;
const MAX_TARGET_KG = 250;
/** The API's limits of a speed */
const MIN_SPEED = 0.01;
const MAX_SPEED = 5;
const FIRST_SPEED = 0.25;
/** The slider's; a field can go past them */
export const SLIDER = { min: 0.05, max: 1.2, step: 0.05 };
/** Of the month's figures, which are four times the week's */
const WEEKS_A_MONTH = 4;
/** How far from today's weight a new goal starts out (draft — Ivan to confirm) */
const FIRST_CHANGE = 0.03;

const toHalf = (kg: number) => Math.round(kg * 2) / 2;

export function newForm({ trendWeightKg }: Basis): GoalForm {
  const target = (change: number) => weightText(toHalf(trendWeightKg * (1 + change)));
  return {
    kind: null,
    targets: {
      LOSE: target(-FIRST_CHANGE),
      MAINTAIN: weightText(trendWeightKg),
      GAIN: target(FIRST_CHANGE),
    },
    speed: FIRST_SPEED,
    typing: null,
    style: null,
    protein: '2',
    fat: '30',
  };
}

export function formOf(goal: GoalChoice, basis: Basis): GoalForm {
  const form = newForm(basis);
  if (goal.targetWeightKg !== null) form.targets[goal.kind] = weightText(goal.targetWeightKg);
  const custom = goal.macroStyle === 'CUSTOM';
  return {
    ...form,
    kind: goal.kind,
    speed: goal.speedKgPerWeek ?? form.speed,
    style: goal.macroStyle,
    protein: custom ? String(goal.proteinGPerKg) : form.protein,
    fat: custom ? String(goal.fatPercent) : form.fat,
  };
}

/** Up or down to the next multiple of `by`, within the limits. A target that can't be read stays */
export function stepped(text: string, direction: 1 | -1, by: number): string {
  const kg = typedNumber(text, { places: 1, min: 0, max: 1000 });
  if (typeof kg === 'string') return text;
  const steps = roundTo(kg / by, 4);
  const next = (direction > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * by;
  return weightText(Math.min(MAX_TARGET_KG, Math.max(MIN_TARGET_KG, next)));
}

/** How many kg a week one unit of a field is */
const kgOf = (field: SpeedField, { trendWeightKg }: Basis) =>
  ({
    kgAWeek: 1,
    percentAWeek: trendWeightKg / 100,
    kgAMonth: 1 / WEEKS_A_MONTH,
    percentAMonth: trendWeightKg / 100 / WEEKS_A_MONTH,
  })[field];

const SPEED_PLACES: Record<SpeedField, number> = {
  kgAWeek: 2,
  percentAWeek: 2,
  kgAMonth: 1,
  percentAMonth: 1,
};

/** The text of a speed field: what is typed in it, or the chosen speed in its unit */
export function speedText({ speed, typing }: GoalForm, field: SpeedField, basis: Basis): string {
  if (typing?.field === field) return typing.text;
  return speed === null ? '' : plainNumber(speed / kgOf(field, basis), SPEED_PLACES[field]);
}

/** The other three fields and the slider follow what is typed in one */
export function typeSpeed(form: GoalForm, field: SpeedField, text: string, basis: Basis) {
  form.typing = { field, text };
  const typed = typedNumber(text, { places: 2, min: 0, max: 1000 });
  const kg = typeof typed === 'number' ? roundTo(typed * kgOf(field, basis), 2) : 0;
  form.speed = kg >= MIN_SPEED && kg <= MAX_SPEED ? kg : null;
}

export interface SplitView {
  targets: Values;
  /** Refused: it can't be chosen */
  problem: string;
  split: MacroSplit | null;
}

export interface GoalRead {
  targetKg: number | null;
  targetProblem: string;
  /** Above 0; null when maintaining or while something is refused */
  changeKg: number | null;
  speedProblem: string;
  /** Null while there is no speed */
  kcal: number | null;
  /** No calories would be left, so there is no going on */
  nothingLeft: boolean;
  /** Said, but no reason to stop */
  warnings: string[];
  splits: Record<MacroStyle, SplitView>;
  /** What is sent, once every step is answered */
  choice: GoalChoice | null;
}

/** What the form means, and what of it is refused. (wording: Ivan's design, where it has the case; the rest draft — Ivan to confirm) */
export function readGoal(form: GoalForm, basis: Basis): GoalRead {
  const kind = form.kind ?? 'LOSE';
  const maintains = kind === 'MAINTAIN';
  const now = roundTo(basis.trendWeightKg, 1);

  const typed = typedNumber(form.targets[kind], {
    places: 1,
    min: MIN_TARGET_KG,
    max: MAX_TARGET_KG,
  });
  let targetProblem = '';
  if (typed === 'too-many-decimals') targetProblem = 'Use at most one decimal place.';
  else if (typeof typed === 'string')
    targetProblem = `Enter a weight between ${MIN_TARGET_KG} and ${MAX_TARGET_KG} kg.`;
  else if (kind === 'LOSE' && typed >= now) {
    targetProblem = `To lose weight, choose a target below your trend weight, ${weightText(now)} kg.`;
  } else if (kind === 'GAIN' && typed <= now) {
    targetProblem = `To gain weight, choose a target above your trend weight, ${weightText(now)} kg.`;
  }
  const targetKg = targetProblem ? null : (typed as number);

  const speed = maintains ? 0 : form.speed;
  const kcal = speed === null ? null : targetKcal(kind, speed, basis);
  const nothingLeft = kcal !== null && kcal <= 0;
  const splits = splitsOf(form, Math.max(0, kcal ?? 0), basis);

  const chosen = form.style && splits[form.style];
  const choice =
    form.kind && targetKg !== null && speed !== null && !nothingLeft && form.style && chosen && !chosen.problem
      ? {
          kind,
          targetWeightKg: targetKg,
          speedKgPerWeek: maintains ? null : speed,
          macroStyle: form.style,
          proteinGPerKg: form.style === 'CUSTOM' ? chosen.split!.proteinGPerKg : null,
          fatPercent: form.style === 'CUSTOM' ? chosen.split!.fatPercent : null,
        }
      : null;

  return {
    targetKg,
    targetProblem,
    changeKg: targetKg === null || maintains ? null : Math.abs(basis.trendWeightKg - targetKg),
    speedProblem: speed === null ? `Enter a speed between ${MIN_SPEED} and ${MAX_SPEED} kg a week.` : '',
    kcal: nothingLeft ? 0 : kcal,
    nothingLeft,
    warnings:
      kcal === null || nothingLeft
        ? []
        : linesCrossed(kind, speed!, kcal, basis).map((line) => WARNINGS[line](basis, maintains)),
    splits,
    choice,
  };
}

const WARNINGS: Record<WarningLine, (basis: Basis, maintains: boolean) => string> = {
  LOSING_FAST: () =>
    `This is faster than ${FAST_PERCENT.LOSE}% of your body weight a week. You may lose muscle and find it hard to keep up.`,
  GAINING_FAST: () =>
    `This is faster than ${FAST_PERCENT.GAIN}% of your body weight a week. More of the gain is likely to be fat.`,
  FAR_BELOW_EXPENDITURE: () => 'This is more than 25% below what you burn now.',
  LOW_CALORIES: ({ sex }, maintains) =>
    `This gives fewer than ${LOW_KCAL[sex].toLocaleString('en-US')} kcal a day, which is very low. Talk to a doctor first` +
    (maintains ? '.' : ', or choose a slower speed.'),
};

function splitsOf(form: GoalForm, kcal: number, basis: Basis): Record<MacroStyle, SplitView> {
  const of = (split: MacroSplit): SplitView => {
    const { carbsKcal: _, ...targets } = targetsOf(kcal, split, basis);
    return { targets, split, problem: '' };
  };
  return {
    HIGH_CARB: of(SPLITS.HIGH_CARB),
    HIGH_PROTEIN: of(SPLITS.HIGH_PROTEIN),
    HIGH_FAT: of(SPLITS.HIGH_FAT),
    CUSTOM: customSplit(form, kcal, basis),
  };
}

function customSplit({ protein, fat }: GoalForm, kcal: number, basis: Basis): SplitView {
  const proteinGPerKg = typedNumber(protein, { places: 1, min: 0.1, max: 10 });
  const fatPercent = typedNumber(fat, { places: 0, min: 1, max: 100 });
  const refused = {
    targets: { kcal, proteinG: 0, fatG: 0, carbsG: 0 },
    split: null,
  };
  if (typeof proteinGPerKg === 'string') return { ...refused, problem: 'Enter 0.1 to 10 g of protein per kg.' };
  if (typeof fatPercent === 'string')
    return {
      ...refused,
      problem: 'Enter fat as a whole number from 1 to 100%.',
    };
  const split = { proteinGPerKg, fatPercent };
  const { carbsKcal, ...targets } = targetsOf(kcal, split, basis);
  return {
    targets,
    split,
    problem: carbsKcal > 0 ? '' : 'This leaves no calories for carbs. Lower the protein or the fat.',
  };
}
