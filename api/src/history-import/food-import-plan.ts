import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { SaveFoodDto, TYPED_PLACES } from '../foods/food.dto';
import { roundTo } from '../foods/nutrition';
import {
  sameName,
  type ExportFood,
  type ExportServing,
} from './custom-foods-reader';

export interface LeftOutFood {
  name: string;
  /** A short sentence for the user */
  reason: string;
}

/** What an import does with each food of the file, in the file's order */
export interface FoodImportPlan {
  toAdd: {
    exportName: string;
    food: SaveFoodDto;
    weightFromIngredients: boolean;
  }[];
  alreadyThere: string[];
  leftOut: LeftOutFood[];
}

// The wording of these and of the names below (draft — Ivan to confirm)
export const NO_VALUES = 'The export lacks its calories, macros or serving';
export const NO_WEIGHT = 'The export has no weight for it';
export const TWICE =
  'Its name is twice in the file, and only the first was read';

// What a message of SaveFoodDto calls a field, in words for the user
const FIELD_NAMES: Record<string, string> = {
  name: 'The name',
  'nutrition.grams': 'The weight in grams',
  'nutrition.kcal': 'The number of calories',
  'nutrition.proteinG': 'The amount of protein',
  'nutrition.fatG': 'The amount of fat',
  'nutrition.carbsG': 'The amount of carbs',
  'servings.0.name': 'The name of the serving',
};

/**
 * Sorts the foods of the file into those to add, those the user has and those
 * left out. Of two rows with one name the first with values counts (draft — Ivan
 * to confirm).
 *
 * @param ownNames the names of the user's foods, now and in earlier exports
 */
export function planFoodImport(
  foods: readonly ExportFood[],
  ownNames: readonly string[],
): FoodImportPlan {
  const own = new Set(ownNames.map(sameName));
  const withValues = new Set(
    foods.filter(({ serving }) => serving).map(({ name }) => sameName(name)),
  );
  const seen = new Set<string>();
  const plan: FoodImportPlan = { toAdd: [], alreadyThere: [], leftOut: [] };

  for (const { name: exportName, serving } of foods) {
    const key = sameName(exportName);
    const name = capitalised(exportName);
    if (!serving && (withValues.has(key) || seen.has(key))) continue;
    if (seen.has(key)) {
      plan.leftOut.push({ name, reason: TWICE });
      continue;
    }
    seen.add(key);
    // Also one without values that the user has typed since
    // (draft — Ivan to confirm)
    if (own.has(key)) {
      plan.alreadyThere.push(name);
      continue;
    }
    if (!serving) {
      plan.leftOut.push({ name, reason: NO_VALUES });
      continue;
    }
    if (serving.grams === null) {
      plan.leftOut.push({ name, reason: NO_WEIGHT });
      continue;
    }
    const weight = roundTo(serving.grams, TYPED_PLACES);
    const food = toFood(name, weight, serving);
    const { weightFromIngredients } = serving;
    const [error] = validateSync(food);
    if (error) {
      const reason = reasonOf(error);
      plan.leftOut.push({
        name,
        // That weight is nowhere in the file
        reason: weightFromIngredients
          ? `${reason} (weighed by its ingredients)`
          : reason,
      });
      continue;
    }
    plan.toAdd.push({ exportName, food, weightFromIngredients });
  }
  return plan;
}

const capitalised = (name: string) =>
  name.replace(/^./u, (first) => first.toUpperCase());

function toFood(
  name: string,
  weight: number,
  { name: servingName, quantity, kcal, proteinG, fatG, carbsG }: ExportServing,
): SaveFoodDto {
  return plainToInstance(SaveFoodDto, {
    name,
    // The values are not rounded: one with two decimal places leaves the food out
    // (draft — Ivan to confirm)
    nutrition: { grams: weight, kcal, proteinG, fatG, carbsG },
    servings: [
      {
        // The weight is for all of them, so 2 slices are one serving, "2 slice"
        // (draft — Ivan to confirm)
        name: quantity === 1 ? servingName : `${quantity} ${servingName}`,
        grams: weight,
      },
    ],
  });
}

/**
 * The first thing wrong with a food, not all of it (draft — Ivan to confirm):
 * "The amount of fat must not be below 0"
 */
function reasonOf(error: ValidationError, parent = ''): string {
  const path = parent + error.property;
  if (error.children?.length) return reasonOf(error.children[0], `${path}.`);
  const [message] = Object.values(error.constraints ?? {});
  return message.replace(error.property, FIELD_NAMES[path] ?? error.property);
}
