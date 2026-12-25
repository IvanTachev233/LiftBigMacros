import { roundTo, sumOf, valuesForGrams } from './nutrition';

// The cases of the API's nutrition.spec.ts: the app must show what the API stores
describe('nutrition', () => {
  describe('valuesForGrams', () => {
    it('keeps the values of 100 g as they are', () => {
      const per100g = { kcal: 389, proteinG: 16.9, fatG: 6.9, carbsG: 66.3 };
      expect(valuesForGrams(per100g, 100)).toEqual(per100g);
    });

    // The largest serving is the hardest: it multiplies the rounding of the
    // stored value the most
    for (const grams of [0.1, 0.7, 3, 7, 28, 30, 33.3, 112.5, 333, 4999.9, 5000]) {
      it(`gives back every value typed for a serving of ${grams} g`, () => {
        const changed: number[] = [];
        for (let tenths = 0; tenths <= 10_000; tenths++) {
          const typed = tenths / 10;
          // As the API stores it
          const stored = roundTo((typed * 100) / grams, 6);
          const back = valuesForGrams({ kcal: stored, proteinG: stored, fatG: stored, carbsG: stored }, grams);
          if (Object.values(back).some((value) => value !== typed)) changed.push(typed);
        }
        expect(changed).toEqual([]);
      });
    }

    it('rounds an amount to one decimal place, a half upwards', () => {
      const per100g = { kcal: 50, proteinG: 1.15, fatG: 2.24, carbsG: 0.05 };
      expect(valuesForGrams(per100g, 100)).toEqual({ kcal: 50, proteinG: 1.2, fatG: 2.2, carbsG: 0.1 });
    });
  });

  describe('sumOf', () => {
    it('adds without the noise of adding decimals', () => {
      const entry = { kcal: 0.1, proteinG: 0.1, fatG: 0.2, carbsG: 1.1 };
      expect(sumOf([entry, entry, entry])).toEqual({ kcal: 0.3, proteinG: 0.3, fatG: 0.6, carbsG: 3.3 });
    });

    it('counts a value that was not given as nothing', () => {
      expect(
        sumOf([
          { kcal: 250, proteinG: null, fatG: null, carbsG: null },
          { kcal: 100, proteinG: 20, fatG: null, carbsG: 5 },
        ]),
      ).toEqual({ kcal: 350, proteinG: 20, fatG: 0, carbsG: 5 });
    });

    it('is zero without entries', () => {
      expect(sumOf([])).toEqual({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 });
    });
  });
});
