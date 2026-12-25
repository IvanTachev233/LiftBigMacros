import { Food } from '../../core/foods.service';
import { sumOf, valuesForGrams, valuesOfPart } from '../../core/nutrition';
import { Ingredient, Recipe } from '../../core/recipes.service';

/** An ingredient as the API answers it */
export const ingredientFrom = (id: string, food: Food, grams: number): Ingredient => ({
  id,
  foodId: food.id,
  name: food.name,
  grams,
  ...valuesForGrams(food.per100g, grams),
});

/** A recipe as the API answers it. Its ingredients' ids start with its own */
export function recipeFrom(
  id: string,
  { name, servings = 4, cookedGrams = null, of }: {
    name: string;
    servings?: number;
    cookedGrams?: number | null;
    of: [Food, number][];
  },
): Recipe {
  const ingredients = of.map(([food, grams], i) => ingredientFrom(`${id}-i${i + 1}`, food, grams));
  const totals = sumOf(ingredients);
  return {
    id,
    name,
    servings,
    cookedGrams,
    ingredients,
    totals,
    perServing: valuesOfPart(totals, 1, servings),
    per100g: cookedGrams === null ? null : valuesOfPart(totals, 100, cookedGrams),
  };
}

/** A recipe as it is answered after one of its foods was deleted */
export const withoutFood = (recipe: Recipe, foodId: string): Recipe => ({
  ...recipe,
  ingredients: recipe.ingredients.map((line) => (line.foodId === foodId ? { ...line, foodId: null } : line)),
});
