import { Food } from '../../core/foods.service';
import { Values, roundTo, sumOf, valuesForGrams, valuesOfPart } from '../../core/nutrition';
import { Ingredient, Recipe, SaveIngredient, SaveRecipe } from '../../core/recipes.service';
import { MAX_NAME_LENGTH } from './food-form';
import { usualAmount, weightOf } from '../log/amount';
import { Problems, TYPED_PLACES, readFields } from './typed-fields';

// The limits of the API's recipe.dto.ts. Change both together.
export const MAX_INGREDIENTS = 100;
const MIN_SERVINGS = 1;
const MAX_SERVINGS = 100;
const MAX_INGREDIENT_GRAMS = 10_000;
const MAX_COOKED_GRAMS = 50_000;

export interface IngredientFields {
  /** Tells the field of one ingredient from another's */
  id: number;
  foodId: string | null;
  name: string;
  grams: string;
  /** As the API answered it last; none for one that was added since */
  saved?: Ingredient;
}

/** What is typed in the editor */
export interface RecipeForm {
  name: string;
  servings: string;
  cookedGrams: string;
  ingredients: IngredientFields[];
  nextId: number;
}

/** The user's foods by id. A food that isn't among them was deleted */
export type FoodsById = ReadonlyMap<string | null, Food>;

export const newRecipeForm = (): RecipeForm => ({
  name: '',
  servings: '1',
  cookedGrams: '',
  ingredients: [],
  nextId: 0,
});

export const recipeFormOf = ({ name, servings, cookedGrams, ingredients }: Recipe): RecipeForm => ({
  name,
  servings: String(servings),
  cookedGrams: String(cookedGrams ?? ''),
  ingredients: ingredients.map((saved, id) => ({
    id,
    foodId: saved.foodId,
    name: saved.name,
    grams: String(saved.grams),
    saved,
  })),
  nextId: ingredients.length,
});

/** With its usual amount as the weight, to be changed */
export function addIngredient(form: RecipeForm, food: Food): IngredientFields {
  const { unit, amount } = usualAmount(food);
  const grams = roundTo(weightOf(unit, amount)!, TYPED_PLACES);
  const added = { id: form.nextId++, foodId: food.id, name: food.name, grams: String(grams) };
  form.ingredients = [...form.ingredients, added];
  return added;
}

export const isFull = ({ ingredients }: RecipeForm) => ingredients.length >= MAX_INGREDIENTS;

/** Enough is typed to try to save it */
export const isStarted = ({ name, servings, ingredients }: RecipeForm) =>
  !!name.trim() && !!servings.trim() && ingredients.length > 0;

/**
 * Finds the ingredients whose food is gone in the recipe as the API has it now.
 * They have new ids when a save went through whose answer was lost.
 */
export function relink(form: RecipeForm, recipe: Recipe | undefined, foods: FoodsById) {
  const left = recipe?.ingredients.filter(({ foodId }) => !foods.has(foodId)) ?? [];
  for (const line of form.ingredients) {
    if (foods.has(line.foodId)) continue;
    line.saved = left.find(({ id }) => id === line.saved?.id) ?? left.find(({ name }) => name === line.name);
    if (line.saved) left.splice(left.indexOf(line.saved), 1);
  }
}

interface Amount {
  values: Values;
  /** Worked out from rounded values, so it can be a little off what will be stored */
  about: boolean;
}

export interface ReadRecipe {
  /** The recipe as typed, to be sent only when there are no problems */
  recipe: SaveRecipe;
  problems: Problems;
  /** The name and the amount of each ingredient; no amount while its weight is refused */
  lines: { name: string; amount: Amount | null }[];
  /** Of the ingredients that have an amount, and the two parts of it that are known */
  whole: Values;
  perServing: Values | null;
  per100g: Values | null;
  /** Whether one of the amounts is */
  about: boolean;
}

/** As the API works it out. A food that is gone left only the rounded values of the saved weight */
function amountOf({ saved }: IngredientFields, food: Food | undefined, grams: number): Amount | null {
  if (Number.isNaN(grams)) return null;
  if (food) return { values: valuesForGrams(food.per100g, grams), about: false };
  return saved ? { values: valuesOfPart(saved, grams, saved.grams), about: grams !== saved.grams } : null;
}

export function readRecipe(form: RecipeForm, foods: FoodsById): ReadRecipe {
  const { problems, number, weight, name } = readFields();

  const recipeName = name('name', form.name, MAX_NAME_LENGTH);
  if (!form.ingredients.length) problems['ingredients'] = 'Add at least one food.';
  const read = form.ingredients.map((line) => {
    const field = `grams-${line.id}`;
    const food = foods.get(line.foodId);
    const grams = weight(field, line.grams, MAX_INGREDIENT_GRAMS);
    if (!food && !line.saved) problems[field] = 'This food was deleted. Remove it.';
    // Only for a food that is gone: the same save sent twice with one is refused
    const source = food ? { foodId: food.id } : { ingredientId: line.saved?.id ?? '' };
    return {
      ingredient: { ...source, grams } satisfies SaveIngredient,
      line: { name: food?.name ?? line.name, amount: amountOf(line, food, grams) },
    };
  });
  const range = `Enter ${MIN_SERVINGS} to ${MAX_SERVINGS}.`;
  const servings = number('servings', form.servings, MIN_SERVINGS, MAX_SERVINGS, {
    empty: 'Enter how many servings it makes.',
    'below-min': range,
    'above-max': range,
  });
  const cookedGrams = form.cookedGrams.trim() ? weight('cookedGrams', form.cookedGrams, MAX_COOKED_GRAMS) : null;

  const lines = read.map(({ line }) => line);
  const amounts = lines.map(({ amount }) => amount).filter((amount) => amount !== null);
  const whole = sumOf(amounts.map(({ values }) => values));
  return {
    recipe: { name: recipeName, servings, cookedGrams, ingredients: read.map(({ ingredient }) => ingredient) },
    problems,
    lines,
    whole,
    // A serving and 100 g come from the whole, as in the API
    perServing: Number.isNaN(servings) ? null : valuesOfPart(whole, 1, servings),
    per100g: cookedGrams ? valuesOfPart(whole, 100, cookedGrams) : null,
    about: amounts.some((amount) => amount.about),
  };
}
