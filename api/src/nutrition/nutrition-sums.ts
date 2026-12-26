import { roundTo, type PartialValues, type Values } from '../foods/nutrition';
import {
  NUTRIENT_NAMES,
  type NutrientName,
  type Nutrients,
} from '../foods/nutrients';
import type { CalendarDate } from '../expenditure/day';

export const MAIN_VALUES = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;
export type ValueName = keyof Values | NutrientName;
export const VALUE_NAMES: ValueName[] = [...MAIN_VALUES, ...NUTRIENT_NAMES];

// As the nutrients of an entry (draft — Ivan to confirm)
const PLACES = 4;

/** Something eaten on a day: an entry, or the one total of an imported day */
export interface EatenLine extends PartialValues {
  nutrients?: Nutrients;
  /** Of a recipe: the nutrients whose sum lacks an ingredient */
  incompleteNutrients?: readonly NutrientName[];
  /** An imported total says nothing about nutrients, so it isn't asked for any */
  imported?: true;
}

/** What was eaten on a day, and whether the day counts */
export interface EatenDay {
  date: CalendarDate;
  partlyLogged: boolean;
  lines: EatenLine[];
}

/** An amount, and how many of the foods had a value for it. With fewer than all it is "at least" */
export interface ValueSum {
  amount: number;
  known: number;
  of: number;
}

/** The value of one line; null when it is unknown, which is not 0 */
function valueOf(
  line: EatenLine,
  name: ValueName,
): { amount: number; whole: boolean } | null {
  const isMain = (MAIN_VALUES as readonly string[]).includes(name);
  const amount = isMain
    ? line[name as keyof Values]
    : line.nutrients?.[name as NutrientName];
  if (amount == null) return null;
  // A recipe that lacks an ingredient's value has a part of it only
  return {
    amount,
    whole: !line.incompleteNutrients?.includes(name as NutrientName),
  };
}

const isNutrient = (name: ValueName) =>
  !(MAIN_VALUES as readonly string[]).includes(name);

/** The lines that are asked for a value */
const linesFor = (name: ValueName, { lines }: EatenDay) =>
  isNutrient(name) ? lines.filter(({ imported }) => !imported) : lines;

/** What a day has of a value */
export function valueOfDay(day: EatenDay, name: ValueName): ValueSum {
  return sumOfLines(linesFor(name, day), name);
}

function sumOfLines(lines: readonly EatenLine[], name: ValueName): ValueSum {
  let amount = 0;
  let known = 0;
  for (const line of lines) {
    const value = valueOf(line, name);
    if (!value) continue;
    amount += value.amount;
    if (value.whole) known += 1;
  }
  return { amount: roundTo(amount, PLACES), known, of: lines.length };
}

/** A usable day but for being over, which only the user's own date can say */
export const counts = (day: EatenDay): boolean =>
  !day.partlyLogged && valueOfDay(day, 'kcal').amount > 0;

/**
 * The daily average of each value over the days given; of one day, its sums.
 * A value that no food has is left out. The days without an entry of their own
 * have no nutrients, so those are averaged over the others
 * (draft — Ivan to confirm).
 */
export function averagesOf(
  days: readonly EatenDay[],
): Partial<Record<ValueName, ValueSum>> {
  const values: Partial<Record<ValueName, ValueSum>> = {};
  for (const name of VALUE_NAMES) {
    const asked = days
      .map((day) => linesFor(name, day))
      .filter((lines) => lines.length > 0);
    const lines = asked.flat();
    if (!lines.some((line) => valueOf(line, name))) continue;
    const sum = sumOfLines(lines, name);
    values[name] = {
      ...sum,
      amount: roundTo(sum.amount / asked.length, PLACES),
    };
  }
  return values;
}
