import { formatNumber } from '@angular/common';
import { LogEntry, QuickAdd } from '../../core/food-log.service';
import { Food } from '../../core/foods.service';
import { Values, roundTo, valuesForGrams, valuesOfPart } from '../../core/nutrition';
import { Recipe } from '../../core/recipes.service';
import { Refusal, typedNumber } from '../../core/typed-number';

interface Limits {
  places: number;
  min: number;
  max: number;
}

// The API's limits of an entry, from its log-entry.dto.ts
const MAX_ENTRY_GRAMS = 10_000;
const GRAMS: Limits = { places: 1, min: 0.1, max: MAX_ENTRY_GRAMS };
const SERVINGS: Limits = { places: 2, min: 0.01, max: 100 };
const KCAL: Limits = { places: 1, min: 0, max: 10_000 };
const MACRO: Limits = { places: 1, min: 0, max: 1000 };
const MAX_NAME_LENGTH = 100;

/** "1,110" and "7.5" */
export const shown = (value: number, places = 1) => formatNumber(value, 'en-US', `1.0-${places}`);

/** Calories on screen are whole numbers (draft — Ivan to confirm) */
export const shownKcal = (kcal: number) => shown(kcal, 0);

/** What an amount is counted in: grams, or servings of some weight */
export interface AmountUnit {
  /** 'grams', or the serving's id */
  id: string;
  /** On its chip */
  label: string;
  /** Beside the number in the field for the amount */
  short: (amount: number | null) => string;
  limits: Limits;
  /** The weight of one; null for a serving of a recipe that wasn't weighed */
  grams: number | null;
}

export const GRAMS_UNIT: AmountUnit = {
  id: 'grams',
  label: 'Grams',
  short: () => 'g',
  limits: GRAMS,
  grams: 1,
};

function servingUnit(serving: { id: string; name: string; grams: number }): AmountUnit {
  const label = `${serving.name} (${shown(serving.grams)} g)`;
  return { id: serving.id, label, short: () => label, limits: SERVINGS, grams: serving.grams };
}

/** What an amount is worked out from: a food, or a product, which has no servings */
export type Measured = Pick<Food, 'name' | 'per100g' | 'servings'>;

export function foodUnits(food: Measured): AmountUnit[] {
  return [GRAMS_UNIT, ...food.servings.map(servingUnit)];
}

/**
 * The amount one tap adds: a food's first serving, or 100 g when it has none,
 * as the API doesn't tell the amount logged last (draft — Ivan to confirm)
 */
export function usualAmount(food: Measured) {
  const [, unit = GRAMS_UNIT] = foodUnits(food);
  const amount = unit === GRAMS_UNIT ? 100 : 1;
  const grams = weightOf(unit, amount)!;
  const serving = food.servings[0];
  return {
    unit,
    amount,
    text: serving ? servingsText(1, serving.name, grams) : gramsText(grams),
    kcal: valuesForGrams(food.per100g, grams).kcal,
  };
}

const servingsOf = ({ servings, cookedGrams }: Pick<Recipe, 'servings' | 'cookedGrams'>): AmountUnit => ({
  id: 'servings',
  label: 'Servings',
  short: (count) => (count === 1 ? 'serving' : 'servings'),
  limits: SERVINGS,
  grams: cookedGrams === null ? null : cookedGrams / servings,
});

/** Grams only when it has a cooked weight */
export function recipeUnits(recipe: Pick<Recipe, 'servings' | 'cookedGrams'>): AmountUnit[] {
  return recipe.cookedGrams === null ? [servingsOf(recipe)] : [GRAMS_UNIT, servingsOf(recipe)];
}

/** A share of the whole recipe, as the API works it out: its values per serving and per 100 g are rounded */
export function recipeValues({ totals, servings, cookedGrams }: Recipe, unit: AmountUnit, amount: number): Values {
  return valuesOfPart(totals, amount, unit === GRAMS_UNIT ? cookedGrams! : servings);
}

/** One tap adds one serving (draft — Ivan to confirm). `refused` when that is more than an entry can hold */
export function usualRecipeAmount(recipe: Recipe) {
  const unit = servingsOf(recipe);
  const values = recipeValues(recipe, unit, 1);
  const refused = typeof readAmount(unit, '1') === 'string' || !!tooMuch(values);
  return { amount: 1, text: `Recipe, ${recipeServingsText(1)}`, kcal: values.kcal, refused };
}

/** The units an entry can be changed in, its own among them, and what it has of it now */
export function entryAmount(entry: LogEntry): { units: AmountUnit[]; unit: AmountUnit; amount: number } {
  const { serving, recipe, grams } = entry;
  if (serving) {
    const unit = servingUnit({ id: 'serving', ...serving });
    return { units: [unit], unit, amount: serving.count };
  }
  if (!recipe) return { units: [GRAMS_UNIT], unit: GRAMS_UNIT, amount: grams! };
  const units = recipeUnits(recipe);
  const { servingCount } = recipe;
  return servingCount === null
    ? { units, unit: GRAMS_UNIT, amount: grams! }
    : { units, unit: units[units.length - 1], amount: servingCount };
}

/** Rounded as the API does */
export function weightOf(unit: AmountUnit, amount: number): number | null {
  return unit.grams === null ? null : roundTo(unit.grams * amount, 3);
}

const gramsText = (grams: number) => `${shown(grams)} g`;

const servingsText = (count: number, name: string, grams: number) =>
  `${shown(count, 2)} × ${name} (${gramsText(grams)})`;

const recipeServingsText = (count: number) => `${shown(count, 2)} ${count === 1 ? 'serving' : 'servings'}`;

/** "150 g", "2 × slice (60 g)" with the weight of both, "1.5 servings", or null for a quick add */
export function amountText({ serving, recipe, grams }: LogEntry): string | null {
  if (serving) return servingsText(serving.count, serving.name, grams!);
  const count = recipe?.servingCount;
  if (count != null) return recipeServingsText(count);
  return grams === null ? null : gramsText(grams);
}

export const entryName = (entry: LogEntry) => entry.name ?? 'Quick add';

/** Why a typed number is refused; nothing typed needs no reason. (wording: draft — Ivan to confirm) */
function reason(refusal: Refusal, { places, min, max }: Limits): string {
  switch (refusal) {
    case 'empty':
      return '';
    case 'not-a-number':
      return 'Enter a number.';
    case 'too-many-decimals':
      return `Use at most ${places} decimal ${places === 1 ? 'place' : 'places'}.`;
    default:
      return `Enter ${shown(min, places)} to ${shown(max)}.`;
  }
}

/** What was typed as a number, or why it is refused */
function read(text: string, limits: Limits): number | string {
  const value = typedNumber(text, limits);
  return typeof value === 'string' ? reason(value, limits) : value;
}

export function readAmount(unit: AmountUnit, text: string): number | string {
  const amount = read(text, unit.limits);
  if (typeof amount === 'string') return amount;
  return (weightOf(unit, amount) ?? 0) > MAX_ENTRY_GRAMS
    ? `One entry is at most ${gramsText(MAX_ENTRY_GRAMS)}.`
    : amount;
}

/** An entry of a recipe holds as much as a quick add at most */
export function tooMuch({ kcal, proteinG, fatG, carbsG }: Values): string {
  if (kcal > KCAL.max) return `One entry is at most ${shown(KCAL.max)} kcal.`;
  return Math.max(proteinG, fatG, carbsG) > MACRO.max
    ? `One entry has at most ${gramsText(MACRO.max)} of protein, fat or carbs.`
    : '';
}

export type QuickAddText = Record<keyof QuickAdd, string>;

export const NO_QUICK_ADD: QuickAddText = { name: '', kcal: '', proteinG: '', fatG: '', carbsG: '' };

export function quickAddText({ name, kcal, proteinG, fatG, carbsG }: QuickAdd): QuickAddText {
  const text = (value: string | number | null) => String(value ?? '');
  return { name: text(name), kcal: text(kcal), proteinG: text(proteinG), fatG: text(fatG), carbsG: text(carbsG) };
}

/** The quick add that was typed, or null while a field is refused; and why, for each field */
export function readQuickAdd(text: QuickAddText): { quickAdd: QuickAdd | null; problems: QuickAddText } {
  const name = text.name.trim();
  const kcal = read(text.kcal, KCAL);
  const [proteinG, fatG, carbsG] = [text.proteinG, text.fatG, text.carbsG].map((typed) => read(typed, MACRO));
  const problem = (value: number | string) => (typeof value === 'string' ? value : '');
  const problems = {
    name: name.length > MAX_NAME_LENGTH ? `Use at most ${MAX_NAME_LENGTH} characters.` : '',
    kcal: problem(kcal),
    proteinG: problem(proteinG),
    fatG: problem(fatG),
    carbsG: problem(carbsG),
  };
  if (typeof kcal === 'string' || Object.values(problems).some(Boolean)) return { quickAdd: null, problems };
  const macro = (value: number | string) => (typeof value === 'number' ? value : null);
  return {
    quickAdd: { name: name || null, kcal, proteinG: macro(proteinG), fatG: macro(fatG), carbsG: macro(carbsG) },
    problems,
  };
}
