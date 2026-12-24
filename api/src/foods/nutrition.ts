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

// Decimal places of the values per 100 g. Enough for the values typed for a
// serving of up to 5,000 g to come back exactly (draft — Ivan to confirm)
const STORED_PLACES = 6;
// Decimal places of an amount's calories and macros, halves rounded up
// (draft — Ivan to confirm)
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

function mapValues(values: Values, change: (value: number) => number): Values {
  return {
    kcal: change(values.kcal),
    proteinG: change(values.proteinG),
    fatG: change(values.fatG),
    carbsG: change(values.carbsG),
  };
}

/** The values of 100 g, from those of a weight */
export function valuesPer100g(values: Values, grams: number): Values {
  return mapValues(values, (value) =>
    roundTo((value * 100) / grams, STORED_PLACES),
  );
}

/** The values of a weight, from those of 100 g */
export function valuesForGrams(per100g: Values, grams: number): Values {
  return mapValues(per100g, (value) =>
    roundTo((value * grams) / 100, SHOWN_PLACES),
  );
}

/**
 * A day's totals: the sum of the values its entries show. A macro that wasn't
 * given counts as 0 (draft — Ivan to confirm).
 */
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
