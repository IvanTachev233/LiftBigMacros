import { Basis, GoalKind, SPLITS, linesCrossed, targetKcal, targetsOf } from './goal-rules';

// The examples of the API's targets.spec.ts, which these rules have to agree with
describe('The rules of a goal', () => {
  const basis = (expenditureKcal: number, trendWeightKg: number, sex: Basis['sex'] = 'MALE'): Basis => ({
    expenditureKcal,
    trendWeightKg,
    sex,
  });
  const lines = (kind: GoalKind, speed: number, of: Basis) =>
    linesCrossed(kind, speed, targetKcal(kind, speed, of), of);

  it("work out the calories of the spec's examples, to 25 kcal", () => {
    expect(targetKcal('LOSE', 0.5, basis(3086, 73.2))).toBe(2525);
    expect(targetKcal('MAINTAIN', 0, basis(3086, 73.2))).toBe(3075);
    expect(targetKcal('GAIN', 0.25, basis(2500, 80))).toBe(2775);
    expect(targetKcal('LOSE', 3, basis(2000, 80))).toBe(-1300);
    for (const [expenditure, kcal] of [
      [2512.4, 2500],
      [2512.5, 2525],
      [2537.4, 2525],
    ]) {
      expect(targetKcal('MAINTAIN', 0, basis(expenditure, 73.2))).toBe(kcal);
    }
  });

  it('split them by each style, to 5 g', () => {
    const grams = (split: { proteinGPerKg: number; fatPercent: number }, of = basis(2500, 80)) => {
      const { proteinG, fatG, carbsG } = targetsOf(targetKcal('MAINTAIN', 0, of), split, of);
      return [proteinG, fatG, carbsG];
    };
    expect(grams(SPLITS.HIGH_CARB)).toEqual([160, 55, 340]);
    expect(grams(SPLITS.HIGH_PROTEIN)).toEqual([190, 70, 280]);
    expect(grams(SPLITS.HIGH_FAT)).toEqual([160, 110, 220]);
    expect(grams({ proteinGPerKg: 1.5, fatPercent: 30 })).toEqual([120, 85, 315]);
    expect(grams(SPLITS.HIGH_CARB, basis(3086, 73.2))).toEqual([145, 70, 465]);
    // No carbs, and not less, when protein and fat take it all
    expect(grams(SPLITS.HIGH_PROTEIN, basis(1500, 150))[2]).toBe(0);
  });

  it('name each line that is crossed, and none that is just reached', () => {
    expect(lines('LOSE', 0.6, basis(3200, 60))).toEqual([]);
    expect(lines('LOSE', 0.7, basis(3200, 60))).toEqual(['LOSING_FAST']);
    expect(lines('GAIN', 0.35, basis(2800, 70))).toEqual([]);
    expect(lines('GAIN', 0.36, basis(2800, 70))).toEqual(['GAINING_FAST']);
    expect(lines('LOSE', 0.5, basis(2200, 120))).toEqual([]);
    expect(lines('LOSE', 0.55, basis(2200, 120))).toEqual(['FAR_BELOW_EXPENDITURE']);
    expect(lines('LOSE', 0.3, basis(1830, 80))).toEqual([]);
    expect(lines('LOSE', 0.3, basis(1800, 80))).toEqual(['LOW_CALORIES']);
    expect(lines('LOSE', 0.2, basis(1420, 60, 'FEMALE'))).toEqual([]);
    expect(lines('LOSE', 0.2, basis(1400, 60, 'FEMALE'))).toEqual(['LOW_CALORIES']);
    expect(lines('MAINTAIN', 0, basis(1400, 60))).toEqual(['LOW_CALORIES']);
    expect(lines('LOSE', 1, basis(2000, 80))).toEqual(['LOSING_FAST', 'FAR_BELOW_EXPENDITURE', 'LOW_CALORIES']);
    for (const kg of [57, 58, 70, 110, 114]) expect(lines('LOSE', kg / 100, basis(6000, kg))).toEqual([]);
  });
});
