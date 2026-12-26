import { DayGoal } from '../../core/goals.service';
import { NutrientTarget, NutrientTargetKind, NutrientTargetValue } from '../../core/nutrient-targets.service';
import { FoodValue, isNutrient } from '../../core/nutrients';
import { Values } from '../../core/nutrition';
import { shown, shownKcal } from '../log/amount';
import { shownNutrient } from './nutrient-rows.component';

/** (Ivan's design, 2026-12-26) */
export const KIND_NAMES: Record<NutrientTargetKind, string> = {
  MIN: 'Reach at least',
  MAX: 'Stay below',
  NONE: 'No target',
};

/** The target of a value on a day: the goal's for calories and macros, else the nutrient's own. Null without one */
export function targetOf(
  value: FoodValue,
  goal: DayGoal | undefined,
  own: NutrientTarget | undefined,
): { amount: number; max: boolean } | null {
  if (!isNutrient(value.name)) {
    const amount = goal?.targets?.[value.name as keyof Values];
    return amount ? { amount, max: false } : null;
  }
  return own && own.kind !== 'NONE' && own.amount ? { amount: own.amount, max: own.kind === 'MAX' } : null;
}

/** An eaten amount as it is written */
export const amountOf = ({ name }: FoodValue, amount: number) =>
  name === 'kcal' ? shownKcal(amount) : shownNutrient(amount);

/** A target as it was typed: up to three decimal places */
export const targetText = (amount: number) => shown(amount, 3);

/** "reach at least 14 mg", or "no target" */
export const targetInWords = ({ kind, amount }: NutrientTargetValue, unit: string) =>
  kind === 'NONE' || amount === null
    ? KIND_NAMES.NONE.toLowerCase()
    : `${KIND_NAMES[kind].toLowerCase()} ${targetText(amount)} ${unit}`;
