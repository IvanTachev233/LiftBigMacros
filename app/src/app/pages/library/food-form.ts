import { Food, SaveFood } from '../../core/foods.service';
import { Values, roundTo } from '../../core/nutrition';
import { Refusal, typedNumber } from '../../core/typed-number';

// The limits of the API's food.dto.ts. Change both together.
const MAX_NAME_LENGTH = 100;
const MAX_SERVING_NAME_LENGTH = 50;
export const MAX_SERVINGS = 20;
const MIN_GRAMS = 0.1;
const MAX_GRAMS = 5000;
const TYPED_PLACES = 1;

/** The four values, with the most of each per 100 g and what a label's rounding may add to that */
export const VALUE_FIELDS = [
  { key: 'kcal', label: 'Calories (kcal)', empty: 'Enter the calories.', unit: 'kcal', max: 1000, margin: 5 },
  { key: 'proteinG', label: 'Protein (g)', empty: 'Enter the protein, or 0.', unit: 'g', max: 100, margin: 0.5 },
  { key: 'fatG', label: 'Fat (g)', empty: 'Enter the fat, or 0.', unit: 'g', max: 100, margin: 0.5 },
  { key: 'carbsG', label: 'Carbs (g)', empty: 'Enter the carbs, or 0.', unit: 'g', max: 100, margin: 0.5 },
] as const;

// (wording here and below: draft — Ivan to confirm)
const NUMBER_MESSAGES = {
  'not-a-number': 'Enter a number, such as 12.5.',
  'too-many-decimals': 'Use at most one decimal place, and nothing between thousands.',
};

export interface ServingFields {
  /** Tells the fields of one serving from another's */
  id: number;
  name: string;
  grams: string;
}

/** What is typed in the editor */
export interface FoodForm {
  name: string;
  perServing: boolean;
  /** The serving the values are typed for. Without a name only its weight counts */
  basis: ServingFields;
  /** Its place among the servings, kept so that saving alone changes no order */
  basisAt: number;
  /** The serving the values were for before they became per 100 g */
  formerBasis?: ServingFields;
  values: Record<keyof Values, string>;
  /** The other servings, or all of them when the values are per 100 g */
  servings: ServingFields[];
  nextId: number;
}

/** The message for each field that is wrong, by the field's name, in the order they are checked */
export type Problems = Record<string, string>;

/** Stands in for the serving the values are for until one is typed */
const placeholder = (id: number): ServingFields => ({ id, name: 'Serving', grams: '' });
const isPlaceholder = ({ name, grams }: ServingFields) => name === 'Serving' && !grams.trim();

export function newForm(): FoodForm {
  return {
    name: '',
    perServing: false,
    basis: placeholder(0),
    basisAt: 0,
    values: { kcal: '', proteinG: '', fatG: '', carbsG: '' },
    servings: [],
    nextId: 1,
  };
}

export function formOf({ name, nutrition, servings }: Food): FoodForm {
  const form = newForm();
  form.name = name;
  for (const { key } of VALUE_FIELDS) form.values[key] = String(nutrition[key]);
  form.servings = servings.map((serving, id) => ({ id, name: serving.name, grams: String(serving.grams) }));
  form.basis.id = servings.length;
  form.nextId = servings.length + 1;
  if (nutrition.grams === 100) return form;

  form.perServing = true;
  const at = servings.findIndex(({ grams }) => grams === nutrition.grams);
  if (at >= 0) {
    [form.basis] = form.servings.splice(at, 1);
    form.basisAt = at;
  } else {
    form.basis = { ...form.basis, name: '', grams: String(nutrition.grams) };
  }
  return form;
}

/**
 * Keeps the servings: the one the values were for joins the list when they
 * become per 100 g. When they become per serving, that one is taken out again,
 * or the first of the list, unless one was begun. The values stay as typed (draft — Ivan to confirm).
 */
export function setPerServing(form: FoodForm, perServing: boolean) {
  if (perServing === form.perServing) return;
  form.perServing = perServing;
  const { basis, servings } = form;
  if (!perServing && basis.name.trim() && basis.grams.trim()) {
    servings.splice(form.basisAt, 0, basis);
    form.formerBasis = basis;
    form.basis = placeholder(form.nextId++);
  } else if (perServing && isPlaceholder(basis) && servings.length) {
    form.basisAt = Math.max(0, servings.findIndex((serving) => serving === form.formerBasis));
    [form.basis] = servings.splice(form.basisAt, 1);
  }
}

/** All servings the food will have, in their order */
function servingsOf({ perServing, basis, basisAt, servings }: FoodForm): ServingFields[] {
  if (!perServing || !basis.name.trim()) return servings;
  return [...servings.slice(0, basisAt), basis, ...servings.slice(basisAt)];
}

export const isFull = (form: FoodForm) => servingsOf(form).length >= MAX_SERVINGS;

/** The food as typed, to be sent only when there are no problems */
export function readForm(form: FoodForm): { food: SaveFood; problems: Problems } {
  const problems: Problems = {};

  const number = (field: string, text: string, min: number, max: number, messages: Partial<Record<Refusal, string>>) => {
    const value = typedNumber(text, { places: TYPED_PLACES, min, max });
    if (typeof value === 'number') return value;
    problems[field] = { ...NUMBER_MESSAGES, ...messages }[value] ?? '';
    return NaN;
  };
  const weight = (field: string, text: string) =>
    number(field, text, MIN_GRAMS, MAX_GRAMS, {
      empty: 'Enter the weight.',
      'below-min': `Use at least ${MIN_GRAMS} g.`,
      'above-max': `Use at most ${MAX_GRAMS} g.`,
    });
  const name = (field: string, text: string, max: number) => {
    const typed = text.trim();
    if (!typed) problems[field] = 'Enter a name.';
    if (typed.length > max) problems[field] = `Use at most ${max} characters.`;
    return typed;
  };

  const foodName = name('name', form.name, MAX_NAME_LENGTH);
  const grams = form.perServing ? weight(`serving-grams-${form.basis.id}`, form.basis.grams) : 100;

  const [kcal, proteinG, fatG, carbsG] = VALUE_FIELDS.map(({ key, empty, unit, max, margin }) => {
    // A weight that is refused has its own message
    const most = Number.isNaN(grams) ? Infinity : roundTo((max * grams) / 100 + margin, TYPED_PLACES);
    return number(key, form.values[key], 0, most, {
      empty,
      'above-max': `The most for ${grams} g is ${most} ${unit}.`,
    });
  });

  const names = new Set<string>();
  const servings = servingsOf(form).map((serving) => {
    const field = `serving-name-${serving.id}`;
    const read = {
      name: name(field, serving.name, MAX_SERVING_NAME_LENGTH),
      grams: weight(`serving-grams-${serving.id}`, serving.grams),
    };
    // "Slice" and "slice" are the same name
    const same = read.name.toLowerCase();
    if (names.has(same)) problems[field] ??= 'Another serving has this name.';
    names.add(same);
    return read;
  });
  if (servings.length > MAX_SERVINGS) {
    // Only naming the basis can bring them over it: the page adds no more than fit
    const [{ id }, remedy] = form.perServing
      ? [form.basis, 'Leave this empty, or remove one.']
      : [form.servings[0], 'Remove one.'];
    problems[`serving-name-${id}`] = `A food can have at most ${MAX_SERVINGS} servings. ${remedy}`;
  }

  return { food: { name: foodName, nutrition: { grams, kcal, proteinG, fatG, carbsG }, servings }, problems };
}
