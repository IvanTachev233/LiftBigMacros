import { roundTo, type Values } from './nutrition';

export type NutrientUnit = 'g' | 'mg' | 'mcg';

/** How many of each make a gram */
export const PER_GRAM: Record<NutrientUnit, number> = {
  g: 1,
  mg: 1000,
  mcg: 1_000_000,
};

interface Nutrient {
  unit: NutrientUnit;
  /** What it is a part of, and can't be more than */
  partOf?: Exclude<keyof Values, 'kcal'> | 'sugarsG';
}

const G: Nutrient = { unit: 'g' };
const MG: Nutrient = { unit: 'mg' };
const MCG: Nutrient = { unit: 'mcg' };
const OF_PROTEIN: Nutrient = { unit: 'g', partOf: 'proteinG' };
const OF_FAT: Nutrient = { unit: 'g', partOf: 'fatG' };
const OF_CARBS: Nutrient = { unit: 'g', partOf: 'carbsG' };
const OF_SUGARS: Nutrient = { unit: 'g', partOf: 'sugarsG' };

/** Decimal places of an amount as typed: it can be a small part of a gram */
export const NUTRIENT_PLACES = 3;

/**
 * The nutrients a food can have next to its macros, by the groups of ADR 0008.
 * Stored foods, recipes and entries are keyed by these names: one can be added
 * without a migration, but not renamed or given another unit.
 */
export const NUTRIENTS = {
  // Main
  saturatedFatG: OF_FAT,
  sugarsG: OF_CARBS,
  // Not a part of the carbs, as on a UK label
  fibreG: G,
  saltG: G,
  // Carbs
  starchG: OF_CARBS,
  addedSugarsG: OF_SUGARS,
  // Fats
  monounsaturatedFatG: OF_FAT,
  polyunsaturatedFatG: OF_FAT,
  transFatG: OF_FAT,
  omega3G: OF_FAT,
  omega3AlaG: OF_FAT,
  omega3EpaG: OF_FAT,
  omega3DhaG: OF_FAT,
  omega6G: OF_FAT,
  // Amino acids
  cysteineG: OF_PROTEIN,
  histidineG: OF_PROTEIN,
  isoleucineG: OF_PROTEIN,
  leucineG: OF_PROTEIN,
  lysineG: OF_PROTEIN,
  methionineG: OF_PROTEIN,
  phenylalanineG: OF_PROTEIN,
  threonineG: OF_PROTEIN,
  tryptophanG: OF_PROTEIN,
  tyrosineG: OF_PROTEIN,
  valineG: OF_PROTEIN,
  // Vitamins
  vitaminAMcg: MCG,
  vitaminDMcg: MCG,
  vitaminKMcg: MCG,
  vitaminB12Mcg: MCG,
  folateMcg: MCG,
  vitaminB1Mg: MG,
  vitaminB2Mg: MG,
  vitaminB3Mg: MG,
  vitaminB5Mg: MG,
  vitaminB6Mg: MG,
  vitaminCMg: MG,
  vitaminEMg: MG,
  // Minerals
  calciumMg: MG,
  copperMg: MG,
  ironMg: MG,
  magnesiumMg: MG,
  manganeseMg: MG,
  phosphorusMg: MG,
  potassiumMg: MG,
  zincMg: MG,
  seleniumMcg: MCG,
  // Other
  alcoholG: G,
  waterG: G,
  caffeineMg: MG,
  cholesterolMg: MG,
  cholineMg: MG,
};

export type NutrientName = keyof typeof NUTRIENTS;

export const NUTRIENT_NAMES = Object.keys(NUTRIENTS) as NutrientName[];

/** Only those with a value: one that is not here is unknown, which is not 0 */
export type Nutrients = Partial<Record<NutrientName, number>>;

/** As a request gives them, where null counts as left out */
export type TypedNutrients = Partial<Record<NutrientName, number | null>>;

/** The nutrients of a whole recipe */
export interface NutrientSums {
  nutrients: Nutrients;
  /** Those whose sum lacks the value of an ingredient, so it is "at least" */
  incomplete: NutrientName[];
}

// As the macros per 100 g: six, enough for three typed for up to 5,000 g to
// come back exactly
const STORED_PLACES = 6;
// Of an amount. With three, as typed, the smallest value would become 0 in a
// few grams of the food (draft — Ivan to confirm)
const AMOUNT_PLACES = 4;

// Null when none is given, for an empty column
function each(
  nutrients: TypedNutrients | null | undefined,
  of: (value: number) => number,
): Nutrients | null {
  const values: Nutrients = {};
  for (const name of NUTRIENT_NAMES) {
    const value = nutrients?.[name];
    if (value != null) values[name] = of(value);
  }
  return Object.keys(values).length > 0 ? values : null;
}

/** Those of 100 g, from those typed for a weight; null when none was typed */
export function nutrientsPer100g(
  typed: TypedNutrients | null | undefined,
  grams: number,
): Nutrients | null {
  return each(typed, (value) => roundTo((value * 100) / grams, STORED_PLACES));
}

/**
 * Those of a part, such as 2 of 3 servings, from those of the whole. Undefined
 * without any, which leaves the field out of an answer.
 */
export function nutrientsOfPart(
  nutrients: Nutrients | null | undefined,
  part: number,
  whole: number,
): Nutrients | undefined {
  const of = (value: number) => roundTo((value * part) / whole, AMOUNT_PLACES);
  return each(nutrients, of) ?? undefined;
}

/** Those of a weight, from those of 100 g */
export function nutrientsForGrams(
  per100g: Nutrients | null | undefined,
  grams: number,
): Nutrients | undefined {
  return nutrientsOfPart(per100g, grams, 100);
}

/**
 * The sum of what is known of a recipe's ingredients; null when that is nothing
 * (draft — Ivan to confirm)
 */
export function sumOfNutrients(
  ingredients: readonly (Nutrients | null | undefined)[],
): NutrientSums | null {
  const nutrients: Nutrients = {};
  const incomplete: NutrientName[] = [];
  for (const name of NUTRIENT_NAMES) {
    const known = ingredients.flatMap((of) => of?.[name] ?? []);
    if (known.length === 0) continue;
    nutrients[name] = roundTo(
      known.reduce((sum, value) => sum + value, 0),
      AMOUNT_PLACES,
    );
    if (known.length < ingredients.length) incomplete.push(name);
  }
  return Object.keys(nutrients).length > 0 ? { nutrients, incomplete } : null;
}
