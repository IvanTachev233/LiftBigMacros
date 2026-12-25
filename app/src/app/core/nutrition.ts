// The same rules as the API's nutrition.ts, so that an amount shows what will
// be stored for it. Change both together.

/** Calories and macros, of 100 g or of an amount */
export interface Values {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

/** Values where a macro may not have been given */
export type PartialValues = Pick<Values, 'kcal'> & {
  [Macro in 'proteinG' | 'fatG' | 'carbsG']: number | null;
};

// Decimal places of an amount's calories and macros
const SHOWN_PLACES = 1;

/**
 * Rounds halves up, and also a value less than 0.00005 of the last place below
 * a half: 1.15 is held as slightly less, and a product of stored values can
 * miss its half by a little too.
 */
export function roundTo(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(Number((value * factor).toFixed(4))) / factor;
}

/** The values of a part, such as 2 of 3 servings, from those of the whole. Rounded once */
export function valuesOfPart(values: Values, part: number, whole: number): Values {
  const of = (value: number) => roundTo((value * part) / whole, SHOWN_PLACES);
  return {
    kcal: of(values.kcal),
    proteinG: of(values.proteinG),
    fatG: of(values.fatG),
    carbsG: of(values.carbsG),
  };
}

/** The values of a weight, from those of 100 g */
export const valuesForGrams = (per100g: Values, grams: number): Values => valuesOfPart(per100g, grams, 100);

/** The totals of a day or a recipe. A macro that wasn't given counts as 0 */
export function sumOf(entries: readonly PartialValues[]): Values {
  const total = (of: keyof Values) =>
    roundTo(
      entries.reduce((sum, entry) => sum + (entry[of] ?? 0), 0),
      SHOWN_PLACES,
    );
  return {
    kcal: total('kcal'),
    proteinG: total('proteinG'),
    fatG: total('fatG'),
    carbsG: total('carbsG'),
  };
}
