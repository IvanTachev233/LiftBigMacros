import { Food, SaveFood } from '../../core/foods.service';
import { NUTRIENTS, Nutrient, NutrientName, Nutrients } from '../../core/nutrients';
import { Values, roundTo } from '../../core/nutrition';
import { typedNumber } from '../../core/typed-number';
import { Problems, TYPED_PLACES, readFields } from './typed-fields';

// The limits of the API's food.dto.ts and nutrients.ts. Change both together.
export const MAX_NAME_LENGTH = 100;
const MAX_SERVING_NAME_LENGTH = 50;
export const MAX_SERVINGS = 20;
const MAX_GRAMS = 5000;
const NUTRIENT_PLACES = 3;
/** What a label's rounding may add to a macro or a nutrient, in grams */
const MARGIN = 0.5;
const PER_GRAM = { g: 1, mg: 1000, mcg: 1_000_000 };

/** The four values, with the most of each per 100 g and what a label's rounding may add to that */
export const VALUE_FIELDS = [
  { key: 'kcal', label: 'Calories (kcal)', empty: 'Enter the calories.', unit: 'kcal', max: 1000, margin: 5 },
  { key: 'proteinG', label: 'Protein (g)', empty: 'Enter the protein, or 0.', unit: 'g', max: 100, margin: MARGIN },
  { key: 'fatG', label: 'Fat (g)', empty: 'Enter the fat, or 0.', unit: 'g', max: 100, margin: MARGIN },
  { key: 'carbsG', label: 'Carbs (g)', empty: 'Enter the carbs, or 0.', unit: 'g', max: 100, margin: MARGIN },
] as const;

type Whole = 'proteinG' | 'fatG' | 'carbsG' | 'sugarsG';
const WHOLE_NAMES: Record<Whole, string> = { proteinG: 'protein', fatG: 'fat', carbsG: 'carbs', sugarsG: 'sugars' };

/** What a nutrient is a part of, and can't be more than */
function wholeOf({ name, group, unit }: Nutrient): Whole | null {
  if (name === 'addedSugarsG') return 'sugarsG';
  if (name === 'sugarsG' || name === 'starchG') return 'carbsG';
  if (group === 'Fats' && unit === 'g') return 'fatG';
  return group === 'Amino acids' ? 'proteinG' : null;
}

export interface ServingFields {
  /** Tells the fields of one serving from another's */
  id: number;
  name: string;
  grams: string;
  /** Made by the app, and goes again while nobody has changed it */
  suggested?: boolean;
}

type Typed = Record<string, string>;

/** What is typed in the editor */
export interface FoodForm {
  name: string;
  /**
   * The serving that the values are for, or null for 100 g. One of the
   * servings, or one that is not among them, of which only the weight counts.
   */
  basis: ServingFields | null;
  values: Record<keyof Values, string>;
  /** Empty for one that is unknown */
  nutrients: Record<NutrientName, string>;
  servings: ServingFields[];
  nextId: number;
  /** From the last change between 100 g and a serving, for changing back */
  before?: Pick<FoodForm, 'basis' | 'values' | 'nutrients'> & { converted: string };
}

export function newForm(): FoodForm {
  return {
    name: '',
    basis: null,
    values: { kcal: '', proteinG: '', fatG: '', carbsG: '' },
    nutrients: textsOf({}),
    servings: [],
    nextId: 0,
  };
}

const textsOf = (nutrients: Nutrients) =>
  NUTRIENTS.reduce(
    (texts, { name }) => ({ ...texts, [name]: String(nutrients[name] ?? '') }),
    {} as Record<NutrientName, string>,
  );

export function formOf({ name, nutrition, servings }: Food): FoodForm {
  const form = newForm();
  form.name = name;
  for (const { key } of VALUE_FIELDS) form.values[key] = String(nutrition[key]);
  form.nutrients = textsOf(nutrition.nutrients ?? {});
  form.servings = servings.map((serving, id) => ({ id, name: serving.name, grams: String(serving.grams) }));
  form.nextId = servings.length;
  if (nutrition.grams === 100) return form;
  const at = servings.findIndex(({ grams }) => grams === nutrition.grams);
  form.basis = form.servings[at] ?? { id: form.nextId++, name: '', grams: String(nutrition.grams) };
  return form;
}

/** What a serving weighs, or 100 while that is refused */
function gramsOf(serving: ServingFields): number {
  const grams = typedNumber(serving.grams, { places: TYPED_PLACES, min: 0.1, max: MAX_GRAMS });
  return typeof grams === 'number' ? grams : 100;
}

/** For a food without servings, to be given its own name and weight (draft — Ivan to confirm) */
const SUGGESTED = { name: 'Serving', grams: '100', suggested: true };

/**
 * Turns the values into those of 100 g, or of a serving: the one they were for
 * before, or else the first. Without a change in between, turning back gives
 * what was typed again and not a rounded value of a rounded one.
 */
export function setPerServing(form: FoodForm, perServing: boolean) {
  const { basis, before, values, nutrients } = form;
  if (perServing === !!basis) return;
  // The last change went the other way, so it knows the serving there was
  const serving = basis ?? before?.basis ?? form.servings[0] ?? { id: form.nextId++, ...SUGGESTED };
  form.basis = perServing ? serving : null;
  if (before?.converted === fingerprint(form, serving)) {
    form.values = before.values;
    form.nutrients = before.nutrients;
  } else {
    const factor = perServing ? gramsOf(serving) / 100 : 100 / gramsOf(serving);
    form.values = converted(values, factor, TYPED_PLACES);
    form.nutrients = converted(nutrients, factor, NUTRIENT_PLACES);
  }
  form.before = { basis, values, nutrients, converted: fingerprint(form, serving) };

  const { name, grams, suggested } = serving;
  if (!suggested) return;
  if (perServing) form.servings = [...form.servings, serving];
  else if (name === SUGGESTED.name && grams === SUGGESTED.grams) dropServing(form, serving);
}

/** Changes with what is typed for the values, and with the weight of the serving */
const fingerprint = ({ values, nutrients }: FoodForm, { id, grams }: ServingFields) =>
  JSON.stringify([values, nutrients, id, grams]);

/** What can't be read as a number stays as it was typed */
function converted<T extends Typed>(texts: T, factor: number, places: number): T {
  const changed: Typed = { ...texts };
  for (const [key, text] of Object.entries(texts)) {
    const value = typedNumber(text, { places: 6, min: 0, max: Infinity });
    if (typeof value === 'number') changed[key] = String(roundTo(value * factor, places));
  }
  return changed as T;
}

/** The values stay those of a serving that is taken off the list */
export function dropServing(form: FoodForm, serving: ServingFields) {
  form.servings = form.servings.filter((other) => other !== serving);
  // One that the values are not for any more is not taken again
  if (form.before?.basis === serving) form.before = undefined;
}

export const isFull = ({ servings }: FoodForm) => servings.length >= MAX_SERVINGS;

/** Enough is typed to try to save it */
export const isStarted = ({ name, values }: FoodForm) => !!name.trim() && !!values.kcal.trim();

export const filledIn = ({ nutrients }: FoodForm) =>
  Object.values(nutrients).filter((text) => text.trim()).length;

/** Of a nutrient's field, and for its problems */
export const nutrientField = (name: string) => `nutrient-${name}`;

/** The nutrients that have a value */
function readNutrients(
  texts: FoodForm['nutrients'],
  { problems, number }: ReturnType<typeof readFields>,
  { grams, ...macros }: Omit<SaveFood['nutrition'], 'kcal' | 'nutrients'>,
): Nutrients {
  const typed: Nutrients = {};
  for (const nutrient of NUTRIENTS) {
    const { name, unit } = nutrient;
    if (!texts[name].trim()) continue;
    const field = nutrientField(name);
    const mostOf = (whole: number) => roundTo((whole + MARGIN) * PER_GRAM[unit], NUTRIENT_PLACES);
    const most = Number.isNaN(grams) ? Infinity : mostOf(grams);
    const tooMuch = { 'above-max': `The most for ${grams} g is ${most} ${unit}.` };
    const value = number(field, texts[name], 0, most, tooMuch, NUTRIENT_PLACES);
    typed[name] = value;
    // Sugars come before added sugars. One that is refused or unknown says nothing about its parts
    const whole = wholeOf(nutrient);
    const of = whole === null ? undefined : { ...macros, ...typed }[whole];
    if (whole && of !== undefined && value > mostOf(of)) {
      problems[field] = `It can't be more than the ${WHOLE_NAMES[whole]}, ${of} g.`;
    }
  }
  return typed;
}

/** The food as typed, to be sent only when there are no problems */
export function readForm(form: FoodForm): { food: SaveFood; problems: Problems } {
  const fields = readFields();
  const { problems, number, weight, name } = fields;

  const foodName = name('name', form.name, MAX_NAME_LENGTH);
  const grams = form.basis ? weight(`serving-grams-${form.basis.id}`, form.basis.grams, MAX_GRAMS) : 100;

  const [kcal, proteinG, fatG, carbsG] = VALUE_FIELDS.map(({ key, empty, unit, max, margin }) => {
    // A weight that is refused has its own message
    const most = Number.isNaN(grams) ? Infinity : roundTo((max * grams) / 100 + margin, TYPED_PLACES);
    return number(key, form.values[key], 0, most, {
      empty,
      'above-max': `The most for ${grams} g is ${most} ${unit}.`,
    });
  });
  const nutrients = readNutrients(form.nutrients, fields, { grams, proteinG, fatG, carbsG });

  const names = new Set<string>();
  const servings = form.servings.map((serving) => {
    const field = `serving-name-${serving.id}`;
    const read = {
      name: name(field, serving.name, MAX_SERVING_NAME_LENGTH),
      grams: weight(`serving-grams-${serving.id}`, serving.grams, MAX_GRAMS),
    };
    // "Slice" and "slice" are the same name
    const same = read.name.toLowerCase();
    if (names.has(same)) problems[field] ??= 'Another serving has this name.';
    names.add(same);
    return read;
  });

  const nutrition: SaveFood['nutrition'] = { grams, kcal, proteinG, fatG, carbsG };
  if (Object.keys(nutrients).length) nutrition.nutrients = nutrients;
  return { food: { name: foodName, nutrition, servings }, problems };
}
