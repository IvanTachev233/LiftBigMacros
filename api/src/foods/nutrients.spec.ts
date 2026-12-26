import {
  NUTRIENT_NAMES,
  nutrientsForGrams,
  nutrientsOfPart,
  nutrientsPer100g,
  sumOfNutrients,
} from './nutrients';

describe('NUTRIENT_NAMES', () => {
  // The names are in stored foods and in the API: changing one loses values
  it('are the 51 of ADR 0008, each with its unit', () => {
    expect(NUTRIENT_NAMES).toEqual([
      ...['saturatedFatG', 'sugarsG', 'fibreG', 'saltG'],
      ...['starchG', 'addedSugarsG'],
      ...['monounsaturatedFatG', 'polyunsaturatedFatG', 'transFatG'],
      ...['omega3G', 'omega3AlaG', 'omega3EpaG', 'omega3DhaG', 'omega6G'],
      ...['cysteineG', 'histidineG', 'isoleucineG', 'leucineG', 'lysineG'],
      ...['methionineG', 'phenylalanineG', 'threonineG', 'tryptophanG'],
      ...['tyrosineG', 'valineG'],
      ...['vitaminAMcg', 'vitaminDMcg', 'vitaminKMcg', 'vitaminB12Mcg'],
      ...['folateMcg', 'vitaminB1Mg', 'vitaminB2Mg', 'vitaminB3Mg'],
      ...['vitaminB5Mg', 'vitaminB6Mg', 'vitaminCMg', 'vitaminEMg'],
      ...['calciumMg', 'copperMg', 'ironMg', 'magnesiumMg', 'manganeseMg'],
      ...['phosphorusMg', 'potassiumMg', 'zincMg', 'seleniumMcg'],
      ...['alcoholG', 'waterG', 'caffeineMg', 'cholesterolMg', 'cholineMg'],
    ]);
    expect(NUTRIENT_NAMES).toHaveLength(51);
  });
});

describe('nutrientsPer100g and nutrientsForGrams', () => {
  it('keep a 0, and leave out what was not given', () => {
    const typed = { sugarsG: 0, saltG: 1.25, fibreG: null, ironMg: undefined };
    const per100g = nutrientsPer100g(typed, 50);
    expect(per100g).toStrictEqual({ sugarsG: 0, saltG: 2.5 });
    expect(nutrientsForGrams(per100g, 20)).toStrictEqual({
      sugarsG: 0,
      saltG: 0.5,
    });
  });

  it('have nothing to keep without a value', () => {
    for (const typed of [undefined, null, {}, { saltG: null }]) {
      expect(nutrientsPer100g(typed, 100)).toBeNull();
    }
    expect(nutrientsForGrams(null, 100)).toBeUndefined();
  });

  it.each([0.1, 0.7, 7, 28, 33.3, 333, 4999.9, 5000])(
    'give back every value typed for a serving of %d g',
    (grams) => {
      const changed: number[] = [];
      for (let i = 0; i <= 20_000; i++) {
        const typed = i / 1000;
        const per100g = nutrientsPer100g({ ironMg: typed }, grams);
        if (nutrientsForGrams(per100g, grams)?.ironMg !== typed) {
          changed.push(typed);
        }
      }
      expect(changed).toEqual([]);
    },
  );

  it('do not turn the smallest value into 0 in a small amount', () => {
    expect(nutrientsForGrams({ vitaminDMcg: 0.001 }, 5)).toEqual({
      vitaminDMcg: 0.0001,
    });
  });
});

describe('nutrientsOfPart', () => {
  it('takes a part of the whole, to four decimal places', () => {
    const whole = { saltG: 1, ironMg: 0 };
    expect(nutrientsOfPart(whole, 2, 3)).toEqual({ saltG: 0.6667, ironMg: 0 });
  });
});

describe('sumOfNutrients', () => {
  it('adds what is known, and names the sums that lack a value', () => {
    expect(
      sumOfNutrients([
        { saltG: 0.1, sugarsG: 0, fibreG: 2 },
        { saltG: 0.2, sugarsG: 4 },
        { saltG: 0.3, sugarsG: 0, ironMg: 0 },
      ]),
    ).toEqual({
      nutrients: { saltG: 0.6, sugarsG: 4, fibreG: 2, ironMg: 0 },
      incomplete: ['fibreG', 'ironMg'],
    });
  });

  it('counts a food without any nutrients as one that lacks them all', () => {
    expect(sumOfNutrients([{ saltG: 1 }, null])).toEqual({
      nutrients: { saltG: 1 },
      incomplete: ['saltG'],
    });
  });

  it('is nothing when no food has a value', () => {
    expect(sumOfNutrients([null, null])).toBeNull();
    expect(sumOfNutrients([])).toBeNull();
  });
});
