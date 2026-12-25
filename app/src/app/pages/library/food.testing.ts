import { Food, SaveFood } from '../../core/foods.service';
import { roundTo, Values, valuesForGrams } from '../../core/nutrition';

/** A food as the API answers it, from what was sent */
export function foodFrom(id: string, { name, nutrition, servings }: SaveFood): Food {
  const of = (value: number) => roundTo((value * 100) / nutrition.grams, 6);
  const per100g: Values = {
    kcal: of(nutrition.kcal),
    proteinG: of(nutrition.proteinG),
    fatG: of(nutrition.fatG),
    carbsG: of(nutrition.carbsG),
  };
  return {
    id,
    name,
    nutrition,
    per100g,
    servings: servings.map((serving, i) => ({ id: `${id}-${i}`, ...serving, ...valuesForGrams(per100g, serving.grams) })),
  };
}

export const OATS: SaveFood = {
  name: 'Oats',
  nutrition: { grams: 100, kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 },
  servings: [{ name: 'Bowl', grams: 45.5 }],
};

export const BAR: SaveFood = {
  name: 'Bar',
  nutrition: { grams: 30, kcal: 113, proteinG: 9.3, fatG: 0, carbsG: 12.1 },
  servings: [
    { name: 'Bar', grams: 30 },
    { name: 'Box', grams: 180 },
  ],
};
