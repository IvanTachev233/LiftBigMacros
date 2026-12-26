import { HttpTestingController } from '@angular/common/http/testing';
import { NutrientTarget, NutrientTargetValue } from '../../core/nutrient-targets.service';
import { NutrientName, ValueName } from '../../core/nutrients';
import { IntakeDay, Nutrition, ValueSum } from '../../core/nutrition.service';
import { TODAY } from '../trends/trends.testing';

/** 100 g of protein, 50 g of fat and 200 g of carbs, unless told otherwise */
export const intakeDay = (date: string, kcal: number, day: Partial<IntakeDay> = {}): IntakeDay => ({
  date,
  partlyLogged: false,
  kcal,
  proteinG: 100,
  fatG: 50,
  carbsG: 200,
  ...day,
});

/** [amount, foods with a value], or an amount that every food has a value for */
type Sums = Partial<Record<ValueName, number | [number, number]>>;

export function nutritionOf(foods: number, sums: Sums = {}, days: Partial<Nutrition> = {}): Nutrition {
  const values: Partial<Record<ValueName, ValueSum>> = {};
  for (const name of Object.keys(sums) as ValueName[]) {
    const sum = sums[name]!;
    const [amount, known] = typeof sum === 'number' ? [sum, foods] : sum;
    values[name] = { amount, known, of: foods };
  }
  return { from: TODAY, to: TODAY, days: foods ? 1 : 0, foods, values, ...days };
}

const MIN_30: NutrientTargetValue = { kind: 'MIN', amount: 30 };

export const nutrientTarget = (
  nutrient: NutrientName,
  target: NutrientTargetValue = MIN_30,
  byDefault: NutrientTargetValue = target,
): NutrientTarget => ({ nutrient, ...target, default: byDefault });

export const nutritionUrl = (from = TODAY, to = from) => `/api/nutrition?from=${from}&to=${to}`;

/** The two requests for what the Dashboard and the charts show */
export function answerIntake(
  http: HttpTestingController,
  days: IntakeDay[],
  today: Nutrition = nutritionOf(0),
  to = TODAY,
) {
  http.expectOne({ method: 'GET', url: `/api/nutrition/days?to=${to}` }).flush(days);
  http.expectOne({ method: 'GET', url: nutritionUrl(to) }).flush(today);
}

export const answerTargets = (http: HttpTestingController, ...targets: NutrientTarget[]) =>
  http.expectOne({ method: 'GET', url: '/api/nutrient-targets' }).flush(targets);
