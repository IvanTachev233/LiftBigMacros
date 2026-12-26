import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { SaveFoodDto, TYPED_PLACES } from '../foods/food.dto';
import {
  NUTRIENT_NAMES,
  NUTRIENTS,
  type NutrientName,
} from '../foods/nutrients';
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

// The nutrients of ADR 0008 in a sentence (draft — Ivan to confirm)
const NUTRIENT_WORDS: Record<NutrientName, string> = {
  saturatedFatG: 'saturated fat',
  sugarsG: 'sugars',
  fibreG: 'fibre',
  // The file has only the sodium
  saltG: 'salt (2.5 times its sodium)',
  starchG: 'starch',
  addedSugarsG: 'added sugars',
  monounsaturatedFatG: 'monounsaturated fat',
  polyunsaturatedFatG: 'polyunsaturated fat',
  transFatG: 'trans fat',
  omega3G: 'omega-3',
  omega3AlaG: 'omega-3 ALA',
  omega3EpaG: 'omega-3 EPA',
  omega3DhaG: 'omega-3 DHA',
  omega6G: 'omega-6',
  cysteineG: 'cysteine',
  histidineG: 'histidine',
  isoleucineG: 'isoleucine',
  leucineG: 'leucine',
  lysineG: 'lysine',
  methionineG: 'methionine',
  phenylalanineG: 'phenylalanine',
  threonineG: 'threonine',
  tryptophanG: 'tryptophan',
  tyrosineG: 'tyrosine',
  valineG: 'valine',
  vitaminAMcg: 'vitamin A',
  vitaminDMcg: 'vitamin D',
  vitaminKMcg: 'vitamin K',
  vitaminB12Mcg: 'vitamin B12',
  folateMcg: 'folate',
  vitaminB1Mg: 'vitamin B1',
  vitaminB2Mg: 'vitamin B2',
  vitaminB3Mg: 'vitamin B3',
  vitaminB5Mg: 'vitamin B5',
  vitaminB6Mg: 'vitamin B6',
  vitaminCMg: 'vitamin C',
  vitaminEMg: 'vitamin E',
  calciumMg: 'calcium',
  copperMg: 'copper',
  ironMg: 'iron',
  magnesiumMg: 'magnesium',
  manganeseMg: 'manganese',
  phosphorusMg: 'phosphorus',
  potassiumMg: 'potassium',
  zincMg: 'zinc',
  seleniumMcg: 'selenium',
  alcoholG: 'alcohol',
  waterG: 'water',
  caffeineMg: 'caffeine',
  cholesterolMg: 'cholesterol',
  cholineMg: 'choline',
};

// What a message of SaveFoodDto calls a field, in words for the user
const FIELD_NAMES: Record<string, string> = {
  name: 'The name',
  'nutrition.grams': 'The weight in grams',
  'nutrition.kcal': 'The number of calories',
  'nutrition.proteinG': 'The amount of protein',
  'nutrition.fatG': 'The amount of fat',
  'nutrition.carbsG': 'The amount of carbs',
  'servings.0.name': 'The name of the serving',
  ...Object.fromEntries(
    NUTRIENT_NAMES.map((name) => {
      const { unit } = NUTRIENTS[name];
      const amount = `The amount of ${NUTRIENT_WORDS[name]}`;
      return [
        `nutrition.nutrients.${name}`,
        unit === 'g' ? amount : `${amount} in ${unit}`,
      ];
    }),
  ),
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
  serving: ExportServing,
): SaveFoodDto {
  const { name: servingName, quantity, nutrients } = serving;
  const { kcal, proteinG, fatG, carbsG } = serving;
  return plainToInstance(SaveFoodDto, {
    name,
    // Calories and macros are not rounded: one with two decimal places leaves the
    // food out
    // (draft — Ivan to confirm)
    nutrition: { grams: weight, kcal, proteinG, fatG, carbsG, nutrients },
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
  // It opens with the field: "fatG", or "nutrients.saltG" for one of those
  return message.replace(
    /^\S+/,
    (field) => FIELD_NAMES[parent + field] ?? field,
  );
}
